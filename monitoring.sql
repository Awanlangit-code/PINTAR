-- PINTAR v1.3 — jalankan sekali di Supabase SQL Editor proyek khusus PINTAR.
-- Tidak ada data contoh, password, service_role key, atau registrasi publik.
begin;
create table if not exists public.pintar_members (
  id uuid primary key references auth.users(id) on delete cascade,
  code text unique not null check (length(code) between 1 and 40),
  name text not null check (length(name) between 1 and 80),
  role text not null check (role in ('artisan','team')),
  start_date date not null default current_date
);
create table if not exists public.pintar_snapshots (
  member_id uuid primary key references public.pintar_members(id) on delete cascade,
  start_date date not null,
  as_of date not null check (as_of >= start_date),
  rows jsonb not null check (jsonb_typeof(rows)='array'),
  synced_at timestamptz not null default now()
);
alter table public.pintar_members enable row level security;
alter table public.pintar_snapshots enable row level security;
revoke all on public.pintar_members,public.pintar_snapshots from public,anon,authenticated;
grant select on public.pintar_members,public.pintar_snapshots to authenticated;
create or replace function public.pintar_is_team() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from public.pintar_members where id=(select auth.uid()) and role='team')
$$;
revoke all on function public.pintar_is_team() from public,anon,authenticated;
grant execute on function public.pintar_is_team() to authenticated;
drop policy if exists pintar_read_members on public.pintar_members;
create policy pintar_read_members on public.pintar_members for select to authenticated
using (id=(select auth.uid()) or (select public.pintar_is_team()));
drop policy if exists pintar_read_snapshots on public.pintar_snapshots;
create policy pintar_read_snapshots on public.pintar_snapshots for select to authenticated
using (member_id=(select auth.uid()) or (select public.pintar_is_team()));

-- Snapshot atomik: koreksi/hapus catatan lokal mengganti ringkasan lama.
-- Panggilan harus berasal dari akun artisan terdaftar; ID dan waktu dari server.
create or replace function public.pintar_sync(p_as_of date,p_rows jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := auth.uid();
  v_start date; r jsonb; d date; seen date[] := array[]::date[];
  v_sales numeric; v_cost numeric; v_kg numeric; v_stamp timestamptz:=clock_timestamp();
begin
  select start_date into v_start from public.pintar_members where id=v_id and role='artisan';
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
    on conflict(member_id) do update set start_date=excluded.start_date,as_of=excluded.as_of,rows=excluded.rows,synced_at=excluded.synced_at;
  return v_stamp;
end;
$$;
revoke all on function public.pintar_sync(date,jsonb) from public,anon,authenticated;
grant execute on function public.pintar_sync(date,jsonb) to authenticated;
commit;
