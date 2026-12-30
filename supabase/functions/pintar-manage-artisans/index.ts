// PINTAR v1.4 — Supabase Edge Function. Deploy dengan verify_jwt tetap aktif.
// Key admin dibaca dari environment Supabase saja; tidak pernah dikirim ke client.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGIN = "https://awanlangit-code.github.io";
const FIELDS = "id,code,name,start_date,active,role";
const LIMIT = 200;
function publicError(message: string, status = 400) {
  return Object.assign(new Error(message), { status });
}
function headers(origin: string | null) {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}
function result(origin: string | null, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: headers(origin) });
}
function adminKey() {
  const named = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (named) {
    try {
      const keys = JSON.parse(named);
      if (typeof keys.default === "string" && keys.default) return keys.default;
      const first = Object.values(keys).find(k => typeof k === "string" && k.startsWith("sb_secret_"));
      if (typeof first === "string") return first;
    } catch { /* use legacy fallback */ }
  }
  return Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}
function personName(value: unknown) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 80) throw publicError("Nama pengrajin wajib diisi (maksimal 80 karakter).");
  return name;
}
function startDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < "2000-01-01" || value > "2100-12-31") throw publicError("Tanggal mulai tidak valid.");
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw publicError("Tanggal mulai tidak valid.");
  return value;
}
function userId(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    throw publicError("ID pengrajin tidak valid.");
  return value;
}

async function handler(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== ALLOWED_ORIGIN) return result(origin, { message: "Origin tidak diizinkan." }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(origin) });
  if (req.method !== "POST") return result(origin, { message: "Metode tidak diizinkan." }, 405);
  try {
    const token = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i)?.[1];
    if (!token) throw publicError("Masuk sebagai tim pemantau terlebih dahulu.", 401);
    const url = Deno.env.get("SUPABASE_URL"), key = adminKey();
    if (!url || !key) throw publicError("Konfigurasi server belum tersedia.", 503);
    const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    // getUser mengautentikasi JWT ke Supabase Auth, bukan sekadar membaca klaim dari JWT.
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user) throw publicError("Sesi tidak valid. Masuk ulang.", 401);
    const { data: caller, error: callerError } = await admin.from("pintar_members").select("role,active")
      .eq("id", auth.user.id).maybeSingle();
    if (callerError) throw publicError("Migrasi Kelola Pengrajin belum tersedia atau database belum siap.", 503);
    if (!caller || caller.role !== "team" || caller.active !== true) throw publicError("Hanya akun tim aktif yang boleh mengelola pengrajin.", 403);

    if (Number(req.headers.get("content-length") || 0) > 8192) throw publicError("Permintaan terlalu besar.", 413);
    const raw = await req.text();
    if (raw.length > 8192) throw publicError("Permintaan terlalu besar.", 413);
    let body;
    try { body = JSON.parse(raw); } catch { throw publicError("Permintaan tidak valid."); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw publicError("Permintaan tidak valid.");

    if (body.action === "list") {
      const members = [];
      for (let offset = 0; offset < 10000; offset += LIMIT) {
        const { data, error } = await admin.from("pintar_members").select(FIELDS).eq("role", "artisan")
          .order("code", { ascending: true }).order("id", { ascending: true }).range(offset, offset + LIMIT - 1);
        if (error || !Array.isArray(data)) throw publicError("Daftar pengrajin tidak dapat dimuat.", 503);
        members.push(...data);
        if (data.length < LIMIT) return result(origin, { members });
      }
      throw publicError("Daftar pengrajin terlalu besar. Hubungi pengelola.", 503);
    }

    if (body.action === "create") {
      const name = personName(body.name), date = startDate(body.start_date);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw publicError("Alamat email tidak valid.");
      if (password.length < 12 || new TextEncoder().encode(password).length > 72)
        throw publicError("Kata sandi harus minimal 12 karakter dan maksimal 72 byte.");
      if (body.consent !== true) throw publicError("Konfirmasi izin penggunaan email pengrajin terlebih dahulu.");
      // Tidak ada role yang diambil dari request. Akun baru SELALU pengrajin.
      const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (createError || !created.user) {
        const duplicate = createError?.code === "email_exists" || createError?.code === "user_already_exists";
        throw publicError(duplicate ? "Email sudah digunakan. Gunakan email berbeda." : "Akun belum berhasil dibuat. Periksa email dan kebijakan kata sandi.", duplicate ? 409 : 400);
      }
      const id = created.user.id;
      const { data: registered, error: registerError } = await admin.rpc("pintar_register_artisan", { p_user_id: id, p_name: name, p_start: date });
      const row = Array.isArray(registered) ? registered[0] : registered;
      if (!registerError && row?.code) return result(origin, { member: row }, 201);

      // Hanya akun yang baru dibuat di request ini. Periksa dulu agar tidak
      // menghapus akun yang ternyata sudah terdaftar setelah gangguan jaringan.
      const { data: existing, error: recheckError } = await admin.from("pintar_members").select(FIELDS).eq("id", id).maybeSingle();
      if (!recheckError && existing?.role === "artisan") return result(origin, { member: existing }, 201);
      if (!recheckError && !existing) {
        const { error: cleanupError } = await admin.auth.admin.deleteUser(id);
        if (!cleanupError) throw publicError("Pendaftaran database gagal; akun baru dibatalkan. Coba lagi setelah migrasi aktif.", 503);
      }
      throw publicError("Status pendaftaran belum pasti. Periksa daftar akun di Supabase sebelum mencoba ulang.", 503);
    }

    if (body.action === "update" || body.action === "set_active") {
      const id = userId(body.id);
      const patch = body.action === "update"
        ? { name: personName(body.name), start_date: startDate(body.start_date) }
        : { active: body.active };
      if (body.action === "set_active" && typeof body.active !== "boolean") throw publicError("Status tidak valid.");
      // Team tidak dapat mengubah peran, ID, kode, atau akun sesama tim melalui fungsi ini.
      const { data: updated, error: updateError } = await admin.from("pintar_members").update(patch)
        .eq("id", id).eq("role", "artisan").select(FIELDS).maybeSingle();
      if (updateError) throw publicError("Perubahan belum tersimpan. Coba lagi.", 503);
      if (!updated) throw publicError("Pengrajin tidak ditemukan.", 404);
      return result(origin, { member: updated });
    }
    throw publicError("Aksi tidak dikenal.");
  } catch (e) {
    // Jangan log request, kata sandi, token, kunci, atau detail pengguna.
    const err = e as Error & { status?: number };
    return result(origin, { message: err.status ? err.message : "Terjadi gangguan server. Periksa konfigurasi Edge Function." }, err.status || 500);
  }
}
Deno.serve(handler);
