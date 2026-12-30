# PINTAR v1.4 — Kelola Pengrajin

Pembaruan ini menambahkan tombol **Kelola pengrajin** setelah login tim. Kode P-xxx unik dibuat otomatis; tim dapat membuat akun baru, mengubah nama dan tanggal awal pemantauan, serta menonaktifkan atau mengaktifkan kembali akses sinkronisasi.

Frontend GitHub Pages dan backend Supabase dideploy terpisah. Untuk proyek PINTAR v1.3 yang sudah berfungsi, lakukan langkah berikut **satu kali**.

## 1. Pasang migrasi database

1. Buka proyek PINTAR di [Dashboard Supabase](https://supabase.com/dashboard).
2. Buka **SQL Editor → New query**.
3. Salin seluruh file [20261230143000_manage_artisans.sql](supabase/migrations/20261230143000_manage_artisans.sql), tempel dan klik **Run**. Jangan mengulang instalasi v1.3, karena migrasi ini mengubah kebijakan akses yang sudah ada.
4. Pastikan muncul `Success. No rows returned`. Cek:

   ```sql
   SELECT code, name, role, start_date, active
   FROM public.pintar_members
   ORDER BY code;
   ```

   Semua anggota lama tetap ada dengan status aktif, dan tabel snapshot tidak dihapus.

## 2. Pasang Edge Function dari Dashboard Supabase

1. Pilih **Edge Functions → Deploy a new function → Via Editor** (label menu dapat sedikit berbeda).
2. Gunakan nama fungsi persis **pintar-manage-artisans**.
3. Ganti seluruh isi `index.ts` dengan kode dari [index.ts](supabase/functions/pintar-manage-artisans/index.ts).
4. Klik **Deploy function**. Pastikan pengaturan **Verify JWT** tetap aktif. Fungsi ini juga memverifikasi token ke Supabase Auth dan memeriksa bahwa pemanggil adalah anggota tim aktif sebelum memproses permintaan.
5. Supabase otomatis menyediakan `SUPABASE_URL` dan secret/service-role key di environment server. Fungsi membaca `SUPABASE_SECRET_KEYS` (terutama key default) atau fallback bawaan. **Jangan menyalin secret key, service_role key, password database, atau password pengrajin ke GitHub atau chat.**
6. Jika pendaftaran publik masih aktif, buka **Authentication → Sign In / Providers** dan nonaktifkan **Allow new users to sign up** serta anonymous sign-ins. Akun baru dibuat oleh tim melalui backend, bukan dengan pendaftaran publik.

Dokumentasi resmi: [Deploy via Dashboard](https://supabase.com/docs/guides/functions/quickstart-dashboard), [Auth Admin Create User](https://supabase.com/docs/reference/javascript/auth-admin-createuser).

Alternatif CLI setelah login dan link ke proyek yang benar:
```sh
supabase functions deploy pintar-manage-artisans
```
Jalankan migrasi SQL terlebih dahulu (SQL Editor atau mekanisme migration yang telah disinkronkan untuk proyek). Jangan menggunakan opsi `--no-verify-jwt`.

## 3. Gunakan dashboard

1. Buka [Dashboard tim PINTAR](https://awanlangit-code.github.io/PINTAR/monitor.html), segarkan halaman, lalu login dengan akun tim.
2. Klik **Kelola pengrajin**. Daftar harus tampil, termasuk akun yang sudah terdaftar.
3. Isi nama, email yang benar, kata sandi awal kuat (minimal 12 karakter; dapat dibuat otomatis), tanggal mulai, dan centang persetujuan. Tim perlu memastikan pengrajin memiliki/mengizinkan penggunaan email tersebut. Simpan kata sandi secara privat sebelum kirim; tidak ada daftar password di dashboard.
4. Klik **Buat akun pengrajin**. Kode baru muncul otomatis, dan anggota baru masuk ke rekap.
5. Berikan email dan kata sandi awal secara privat. Pengrajin menggunakan HP utama → Lainnya → Pemantauan pengrajin → Hubungkan ke tim.
6. Pilih **Ubah** untuk mengedit nama/tanggal mulai, atau **Nonaktifkan** untuk mencabut akses PINTAR. Akun Auth tidak dihapus; transaksi lokal dan snapshot terakhir tetap ada. Aktifkan kembali jika diperlukan.

## 4. Pengujian sebelum penggunaan penelitian

- Login tim; buat dua akun uji dengan email berbeda yang tim kendalikan; cek kode unik dan data lama tetap ada.
- Login dari dua browser/perangkat terpisah; sinkronkan data contoh dan lihat rekap tim. Jangan menggunakan satu tempat penyimpanan lokal untuk dua pengrajin.
- Nonaktifkan satu akun: setelah aplikasi menyegarkan status/sinkronisasi, akses PINTAR harus ditolak tanpa menghapus catatan lokal. Aktifkan kembali dan ulangi login.
- Ubah nama/tanggal mulai dan uji ulang sinkronisasi. Status dinonaktifkan tertera di daftar dan rekap; riwayat terakhir tetap terlihat.
- Pastikan akun artisan tidak melihat tombol Kelola Pengrajin dan bila memanggil Edge Function, mendapat penolakan 403; akun tanpa sesi ditolak 401.
- Verifikasi pengaturan RLS dan jangan membuka hak akses anonim. Uji dengan data fiktif terlebih dahulu; tes lokal dengan mock API tidak menggantikan pengujian Supabase nyata.

```sh
node tests/manage-artisans.test.cjs
node tests/monitor-core.test.cjs
node tests/regression.test.cjs
```
Tes Edge Function menggunakan Node.js 22.13+ dan mock Supabase. Tidak membutuhkan atau memuat kredensial nyata.
