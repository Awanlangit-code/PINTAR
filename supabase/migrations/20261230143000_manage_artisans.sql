-- PINTAR v1.4: jalankan setelah monitoring.sql. Aman dijalankan ulang.
-- Menambah status akun tanpa menghapus data anggota atau snapshot lama.
begin;
alter table public.pintar_members add column if not exists active boolean not null default true;
alter table public.pintar_members enable row level security;
alter table public.pintar_snapshots enable row level security;
revoke all on public.pintar_members,public.pintar_snapshots from public,anon,authenticated;
grant select on public.pintar_members,public.pintar_snapshots to authenticated;
-- Akses server saja: untuk Edge Function yang memeriksa hak tim.
grant select,update on public.pintar_members to service_role;
create or replace function public.pintar_is_team() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from public.pintar_members where id=(select auth.uid()) and role='team' and active)
$$;
revoke all on function public.pintar_is_team() from public,anon,authenticated;
grant execute on function public.pintar_is_team() to authenticated;
create or replace function public.pintar_is_active_artisan() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from public.pintar_members where id=(select auth.uid()) and role='artisan' and active)
$$;
revoke all on function public.pintar_is_active_artisan() from public,anon,authenticated;
grant execute on function public.pintar_is_active_artisan() to authenticated;
drop policy if exists pintar_read_members on public.pintar_members;
create policy pintar_read_members on public.pintar_members for select to authenticated
using ((id=(select auth.uid()) and active) or (select public.pintar_is_team()));
drop policy if exists pintar_read_snapshots on public.pintar_snapshots;
create policy pintar_read_snapshots on public.pintar_snapshots for select to authenticated
using ((member_id=(select auth.uid()) and (select public.pintar_is_active_artisan())) or (select public.pintar_is_team()));

-- Kode P-xxx otomatis, tidak menabrak kode yang sudah didaftarkan secara manual.
create sequence if not exists public.pintar_artisan_code_seq as bigint minvalue 1 start with 1;
revoke all on sequence public.pintar_artisan_code_seq from public,anon,authenticated,service_role;
do $$
declare v_max bigint; v_last bigint;
begin
  select coalesce(max(substring(code from 3)::bigint),0) into v_max
    from public.pintar_members where code ~ '^P-[0-9]{1,15}$';
  select last_value into v_last from public.pintar_artisan_code_seq;
  if v_max>0 and v_max>=v_last then
    perform setval('public.pintar_artisan_code_seq'::regclass,v_max,true);
  end if;
end;
$$;
-- Fungsi ini hanya callable dari backend service_role. Tidak bisa dipanggil oleh pengguna frontend.
create or replace function public.pintar_register_artisan(p_user_id uuid,p_name text,p_start date)
returns public.pintar_members
language plpgsql security definer set search_path = '' as $$
declare
  v_n bigint; v_code text; v_member public.pintar_members%rowtype;
begin
  if p_user_id is null or p_name is null or length(btrim(p_name)) not between 1 and 80
    or p_start is null or p_start not between date '2000-01-01' and date '2100-12-31' then
    raise exception 'Invalid member';
  end if;
  loop
    v_n := nextval('public.pintar_artisan_code_seq'::regclass);
    v_code := 'P-' || lpad(v_n::text,greatest(3,length(v_n::text)),'0');
    insert into public.pintar_members(id,code,name,role,start_date,active)
      values(p_user_id,v_code,btrim(p_name),'artisan',p_start,true)
      on conflict(code) do nothing returning * into v_member;
    if found then return v_member; end if;
  end loop;
end;
$$;
revoke all on function public.pintar_register_artisan(uuid,text,date) from public,anon,authenticated;
grant execute on function public.pintar_register_artisan(uuid,text,date) to service_role;

-- Akun yang dinonaktifkan tidak boleh mengirim snapshot, termasuk dengan token lama.
create or replace function public.pintar_sync(p_as_of date,p_rows jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := auth.uid();
  v_start date; r jsonb; d date; seen date[] := array[]::date[];
  v_sales numeric; v_cost numeric; v_kg numeric; v_stamp timestamptz:=clock_timestamp();
begin
  select start_date into v_start from public.pintar_members where id=v_id and role='artisan' and active for share;
  if v_start is null then raise exception 'Account not authorized' using errcode='42501'; end if;
  if p_as_of is null or p_as_of<v_start or p_as_of>(now() at time zone 'Asia/Jakarta')::date+1 then raise exception 'Invalid date'; end if;
  if p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'Invalid rows'; end if;
  if jsonb_array_length(p_rows)>3660 then raise exception 'Too many rows'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(r)<>'object' or not (r ?& array['date','status','sales','cost','kg']) or (r - array['date','status','sales','cost','kg']) <> '{}'::jsonb
      or jsonb_typeof(r->'date')<>'string' or jsonb_typeof(r->'status')<>'string'
      or jsonb_typeof(r->'sales')<>'number' or jsonb_typeof(r->'cost')<>'number' or jsonb_typeof(r->'kg')<>'number'
      or (r->>'date') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid row'; end if;
    d := (r->>'date')::date;
    v_sales := (r->>'sales')::numeric; v_cost := (r->>'cost')::numeric; v_kg := (r->>'kg')::numeric;
    if d<v_start or d>p_as_of or d=any(seen)
      or (r->>'status') not in ('tx','none')
      or v_sales<0 or v_cost<0 or v_kg<0 or greatest(v_sales,v_cost,v_kg)>1000000000000
      or ((r->>'status')='none' and (v_sales+v_cost+v_kg)<>0)
      or ((r->>'status')='tx' and (v_sales+v_cost)<=0) then raise exception 'Invalid summary'; end if;
    seen := array_append(seen,d);
  end loop;
  if exists(select 1 from public.pintar_snapshots where member_id=v_id and as_of>p_as_of) then raise exception 'Older snapshot'; end if;
  insert into public.pintar_snapshots(member_id,start_date,as_of,rows,synced_at)
    values(v_id,v_start,p_as_of,p_rows,v_stamp)
    on conflict(member_id) do update set start_date=excluded.start_date,as_of=excluded.as_of,rows=excluded.rows,synced_at=excluded.synced_at
    where public.pintar_snapshots.as_of<=excluded.as_of;
  if not found then raise exception 'Older snapshot'; end if;
  return v_stamp;
end;
$$;
revoke all on function public.pintar_sync(date,jsonb) from public,anon,authenticated;
grant execute on function public.pintar_sync(date,jsonb) to authenticated;
commit;
