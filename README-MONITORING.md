# PINTAR – Pemantauan pengrajin

Aplikasi GitHub Pages tetap berjalan seperti biasa (pencatatan lokal, kepatuhan 30 hari, streak tidak reset setelah 30 hari, input harga, OCR dan suara/teks). Dashboard tim ada di `monitor.html` atau **Lainnya → Buka dashboard tim**.

## Cara cepat tanpa database (langsung dapat digunakan)
1. Di HP seorang pengrajin, isi nama profil dan catat transaksi seperti biasa.
2. **Lainnya → Pemantauan pengrajin → Unduh rekap untuk tim (JSON)**. Setujui pengiriman ringkasan dan bagikan berkas kepada tim melalui kanal privat (misalnya chat langsung, bukan repositori publik).
3. Tim membuka dashboard → **Impor rekap JSON**, pilih beberapa berkas. Pilih periode 7, 14, atau 30 hari, atau tanggal sendiri. Klik nama untuk detail harian; unduh CSV. Impor terbarui dari HP yang sama mengganti versi lama, bukan menjumlahkannya. File impor hanya disimpan di memori halaman; setelah menutup halaman, impor ulang.

## Bagikan hasil pemantauan ke WhatsApp (v1.5)
1. Masuk ke dashboard tim dan segarkan data, atau impor rekap manual.
2. Pilih periode dan filter pengrajin/status sesuai laporan, lalu tekan **Bagikan ke WhatsApp**.
3. Periksa pratinjau. Default berupa total ringkasan; centang opsi rincian jika penerima berwenang melihat nama, kode dan rekap setiap pengrajin.
4. Tekan **Buka WhatsApp**, pilih chat/grup yang tepat, periksa kembali, lalu kirim sendiri. Jika pesan terlalu panjang untuk tautan, gunakan **Salin pesan** dan tempel di WA. Tidak ada pengiriman otomatis.
5. Hari yang belum tersinkron ditandai belum ada data, bukan dianggap tidak patuh. Tidak ada password, email akun, foto, atau transaksi mentah dalam pesan. Berbagi laporan tidak mengubah database.

## Kelola pengrajin dari dashboard (v1.4)

Jika backend pemantauan v1.3 sudah berfungsi, gunakan [panduan Kelola Pengrajin](README-KELOLA-PENGRAJIN.md) untuk memasang migrasi dan Edge Function. Setelah itu tim dapat membuat akun dan mengubah status langsung melalui dashboard.

## Aktifkan pemantauan otomatis antarperangkat (setup v1.3)
GitHub Pages tidak menjalankan database. Gunakan satu proyek Supabase yang dikelola tim. Jangan memakai data penelitian sungguhan sebelum menguji hak akses.

1. Buat proyek di [Supabase](https://supabase.com/dashboard). Di SQL Editor jalankan seluruh isi `monitoring.sql` sekali. SQL membuat tabel profil keanggotaan, snapshot ringkasan, RLS, dan satu fungsi untuk memperbarui snapshot. 
2. Pada Authentication, nonaktifkan pendaftaran publik (Allow new users to sign up) dan buat akun email/password secara manual untuk setiap pengrajin dan anggota tim. Jangan memakai kata sandi bersama. Salin UUID dari daftar pengguna.
3. Di SQL Editor daftarkan UUID masing-masing, misalnya (ganti placeholder UUID, nama, kode, dan tanggal mulai sesuai penelitian):

   ```sql
   insert into public.pintar_members(id,code,name,role,start_date)
   values
   ('UUID-AKUN-TIM', 'T-001', 'Tim pemantau', 'team', '2026-12-30'),
   ('UUID-AKUN-PENGRAJIN', 'P-001', 'Nama Pengrajin', 'artisan', '2026-12-30');
   ```

   Tanggal mulai adalah awal periode pemantauan pengrajin yang disetujui; hanya data sejak tanggal itu dikirim.
4. Salin **Project URL** dan **publishable key** (atau legacy anon key) dari proyek. Masukkan di Pengaturan proyek tim pada HP dan Koneksi database di dashboard. Alternatif: isi dua nilai publik di `monitor-config.js` lalu commit agar setiap HP memakai pengaturan default yang sama. **Jangan pernah memasukkan secret/service_role key, password, data pengrajin, atau backup ke GitHub.**
5. Pengrajin membuka Lainnya → Pemantauan, membaca dan mencentang persetujuan, masuk dengan akun pengrajin dan mengonfirmasi bahwa HP adalah perangkat utama. Login/sinkronisasi tidak mengubah transaksi lokal. Selama aplikasi terbuka, perubahan pencatatan mengirim ulang ringkasan, dengan percobaan kembali setelah koneksi pulih. Saat aplikasi ditutup, masuk ulang untuk mengirim perubahan tertunda (sesi sengaja hanya di memori). Tidak ada sinkronisasi di latar belakang saat aplikasi ditutup.
6. Tim masuk ke dashboard dengan akun peran `team`, pilih periode, detail, dan ekspor CSV. Klik Segarkan data untuk memperoleh rekap terbaru. Pengrajin yang belum mengirim ditampilkan sebagai belum ada data; hari yang belum terpantau tidak dihitung dalam penyebut kepatuhan terpantau. Untuk rekap penelitian pilih periode yang sama dengan jadwal studi.

### Keamanan, batasan dan pengujian
- RLS mengizinkan akun pengrajin membaca keanggotaan dan snapshot miliknya sendiri; tim dapat membaca seluruh peserta. Hanya RPC terbatas peran artisan dapat mengganti snapshot sendiri. Tidak ada kebijakan akses anonim, tidak ada kredensial admin di frontend, dan tidak ada registrasi otomatis.
- Data yang diterima hanya tanggal, status pencatatan, penjualan, biaya, berat kedelai; kode/nama ditetapkan tim. Catatan rinci, foto struk, suara, dan nomor telepon tidak masuk database ini.
- Pengrajin tetap bisa menggunakan aplikasi ketika offline. Server menyimpan snapshot terakhir, bukan seluruh transaksi atau cadangan. Satu akun pengrajin dipakai di satu HP utama, karena snapshot terbaru menggantikan sebelumnya. Hapus/koreksi transaksi juga mengganti ringkasan. Keluar menghentikan pengiriman, tidak menghapus rekap yang sudah diterima. Tim dapat menghapus rekap/akun di Supabase sesuai persetujuan dan kebijakan retensi penelitian.
- Uji dua akun pengrajin, satu akun tim, percobaan akses akun tanpa peran tim, putus/sambung koneksi, ubah dan hapus transaksi, tandai libur, dan bandingkan CSV. Hari yang belum tersinkron tidak otomatis dianggap tidak patuh.
- Jika proyek belum dibuat, hanya mode impor manual yang bisa digunakan. Integrasi memerlukan konfigurasi Supabase dan uji end-to-end pada proyek nyata sebelum penggunaan penelitian.
- Dokumentasi: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Database functions](https://supabase.com/docs/guides/database/functions).

### Jalankan pengujian kode
Dari root repositori, gunakan Node.js 18 atau lebih baru:
```sh
node tests/regression.test.cjs
node tests/monitor-core.test.cjs
node tests/whatsapp-share.test.cjs
```
Pengujian otomatis mencakup alur input/streak, ringkasan, koreksi, status belum terpantau, serta simulasi API. Uji integrasi pada Supabase nyata tetap diperlukan.
