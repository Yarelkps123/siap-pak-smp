# SIAP-PAK-SMP

**Sistem Informasi Administrasi Pembelajaran Pendidikan Agama Kristen & Budi Pekerti (SMP Kelas VII, VIII, IX — Kurikulum Merdeka Fase D)**

Aplikasi web ringan tanpa perlu instalasi backend/Node.js. Cukup buka `index.html` langsung di browser atau jalankan melalui server HTTP lokal.

## Fitur Lengkap

1. **Login Template (4 Peran) & Daftar User Baru** (`auth.js`)
   - Tersedia tombol **Daftar User Baru** di halaman login khusus untuk mendaftarkan akun **User (Guru PAK-BP)** secara mandiri beserta **Unit Tugas (Sekolah)** dan **Wilayah / MGMP**. Akun **Pengawas** tidak dapat mendaftar sendiri — hanya dapat ditambahkan oleh **Ketua MGMP PAK SMP** (khusus wilayahnya) atau **Master Admin** (dikunci di UI, trigger database `private.handle_new_user()`, dan Edge Function `admin-manage-user`).
   - **Master Admin:** `admin` / `admin123` — akses penuh global (**Master Template**, **Logo Aplikasi**, semua akun **Ketua MGMP / Guru / Pengawas**, Backup/Restore Master, & Reset Data).
   - **Ketua MGMP PAK SMP (Admin Lokal):** `mgmp` / `mgmp123` — mengelola akun **Guru & Pengawas lokal** dalam wilayah MGMP-nya, meninjau perangkat ajar seluruh guru binaannya (filter **Unit Tugas** & **Nama Guru**), serta **Backup/Restore lokal MGMP** *(tidak bisa mengubah Master Template, Logo Aplikasi, atau MGMP lain)*.
   - **User (Guru PAK):** `guru` / `guru123` — ruang kerja pribadi terisolasi (`Salin dari Master Template`), upload dokumen, Logo Dinas/Sekolah, Layout Editor, cetak/ekspor PDF/Word/Excel. **Tidak dapat mengakses Backup/Restore, Logo Aplikasi, maupun Kelola Pengguna.**
   - **Pengawas (Read-Only):** `pengawas` / `pengawas123` — hanya dapat login dan **membaca semua guru lokal** dengan filter **Unit Tugas (Sekolah)** dan **Nama Guru / User**. Fitur download, cetak/PDF, copy/cut, klik kanan, drag/seleksi teks, edit, dan upload dinonaktifkan, disertai watermark pengguna & layar pelindung otomatis saat jendela kehilangan fokus / upaya tangkapan layar.
   - **Keamanan Sandi & Lupa Kata Sandi:** Tersedia tautan **Lupa kata sandi?** di halaman login untuk seluruh peran (`Guru`, `Pengawas`, `Ketua MGMP`, `Master Admin`) yang memverifikasi email pendaftaran awal, mencatat tanda `Minta reset` di Kelola Pengguna, serta menyiapkan permintaan email (`mailto:`) ke Admin/Ketua MGMP. Tersedia pula **Reset Sandi Sementara** (sekali lihat, wajib diganti saat login berikutnya) dan **Ganti Kata Sandi Saya** di footer sidebar. *(Pengiriman tautan reset otomatis ke inbox email membutuhkan koneksi backend **Supabase Auth** atau **Firebase Auth**.)*
   - *(Catatan: autentikasi lokal berbasis `localStorage` untuk demo/prototipe/penggunaan lokal.)*

2. **Perangkat Kurikulum Terintegrasi** (`data.js`, `modul.js`, `app.js`)
   - **Beranda:** Ringkasan KPI, grafik sebaran JP per elemen, tabel perbandingan Kelas VII–IX, dan akses cepat.
   - **CP (Fase D):** Rujukan BSKAP No. 032/H/KR/2024 — Rasional, CP Umum, 4 Elemen, dan 10 Subelemen (bisa dicari, difilter, dan diedit).
   - **TP (Tujuan Pembelajaran):** 42 TP bawaan (14 TP per kelas) lengkap dengan Bab, lingkup materi, ayat Alkitab, dimensi P5, dan JP (Tambah/Edit/Hapus).
   - **ATP (Alur Tujuan Pembelajaran):** Atur urutan dengan tombol `↑ / ↓`, indikator, asesmen, sumber belajar, dan akumulasi JP otomatis.
   - **KKTP:** 3 pendekatan resmi Kurikulum Merdeka — **Rubrik (4 Level)**, **Deskripsi Kriteria**, dan **Interval Nilai** (KKM dapat diatur).
   - **Modul Ajar (Pembelajaran Mendalam / Deep Learning):** 42 draf lengkap sesuai format terbaru Kemendikdasmen (A. Identitas, B. Identifikasi & **8 Dimensi Profil Lulusan**, C. 4 Pilar Desain Pembelajaran, D. Pengalaman Belajar: **Berkesadaran, Bermakna, Menggembirakan** + **Memahami, Mengaplikasi, Merefleksi**, E. Asesmen Awal/Proses/Akhir, F. Lampiran LKPD, Bahan Bacaan, Refleksi Guru & Rubrik KKTP, **G. Link Video Pembelajaran** dengan pratinjau/embed YouTube otomatis, serta **H. PowerPoint Materi Ajar** berisi link Canva/Google Slides/Drive, galeri gambar/video per bab, & **ekspor `.pptx` otomatis** lewat `PptxGenJS`).
   - **Prota (Program Tahunan):** Kelas VII (`72 JP`), Kelas VIII (`72 JP`), Kelas IX (`64 JP`) — tersinkronisasi otomatis dengan TP, ATP, dan Prosem.
   - **Prosem (Program Semester):** Matriks interaktif per bulan & pekan efektif, status pekan (`Efektif`, `STS`, `SAS/SAT`, `US`, `Libur`), distribusi otomatis, dan indikator selisih JP.

3. **Upload File Otomatis (Word / PDF)** (`importer.js`)
   - Tersedia pada halaman **CP**, **TP**, **ATP**, dan **KKTP**.
   - Mendukung `.docx` (`mammoth.js`), `.pdf` berbasis teks (`pdf.js`), `.doc` (HTML/ekspor SIAP-PAK-SMP), dan `.txt` dengan modal pratinjau sebelum diterapkan.

4. **Multi-Tenant Workspace & Sistem Master Template**
   - **Master Template Bank (`siap_pak_smp_master_v1`):** Dikelola oleh **Master Admin** tanpa menimpa draf guru yang sudah diedit.
   - **Ruang Kerja Pribadi per Guru (`siap_pak_smp_ws_<user_id>`):** Saat login pertama kali, guru dapat memilih **Salin dari Master Template** atau mulai ruang kosong. Data sekolah, logo, CP/TP/ATP/KKTP/Modul/Prota/Prosem terisolasi per akun guru.
   - **Peninjauan Per Unit Tugas & Nama Guru:** Dropdown berjenjang **Semua Unit Tugas (Sekolah)** → **Nama Guru / User** memungkinkan **Pengawas** (Read-Only penuh), **Ketua MGMP**, maupun **Master Admin** meninjau perangkat ajar guru tanpa mengubah data mereka.
   - Blueprint database relasional PostgreSQL/Supabase Multi-Tenant tersedia di [`schema.sql`](./schema.sql).

5. **Logo Aplikasi, Logo Dinas/Sekolah, Foto Pengguna & Layout Editor**
   - **Logo Aplikasi** (sidebar & halaman login) disimpan global dan **hanya dapat diubah oleh Master Admin**.
   - **Logo Dinas Pendidikan (kiri)** & **Logo Sekolah (kanan)** pada Kop Surat dapat diunggah/diubah oleh **User (Guru)** dan **Master Admin**.
   - **Layout Editor (Atur Tampilan Cetak):** Pilih ukuran kertas (`A4` / `F4`), orientasi (`Landscape` / `Portrait`), margin (`10/12/15/20 mm`), font (`Calibri`, `Times New Roman`, `Arial`, `Georgia`), ukuran font, dan posisi logo kop surat.
   - Setiap akun memiliki **Foto Pengguna** terpisah (tampil di sidebar, Beranda, dan Kelola Pengguna).

6. **Mesin Ekspor Multi-Format & Cadangan**
   - **Cetak / Simpan PDF** dengan tata letak dinamis (`@page` sesuai Layout Editor), Kop Surat berlogo & tanda tangan.
   - **Ekspor Word (`.docx`)** asli menggunakan `docx.js` *(fallback otomatis ke `.doc` saat offline)*.
   - **Ekspor Excel (`.xlsx`)** asli menggunakan **SheetJS** dengan rumus `SUM(...)`, plus **Paket Excel Lengkap (`.xlsx`)** berisi 7 sheet (`CP`, `TP`, `ATP`, `KKTP`, `Prota`, `Prosem S1`, `Prosem S2`).
   - **Backup/Pulihkan JSON (`.json`)** khusus Master Admin.

## Struktur File
- `index.html` — Kerangka aplikasi, template login, modal & pustaka ekspor
- `styles.css` — Tema visual responsif, workspace bar, layout editor & gaya cetak
- `data.js` — Data awal CP, TP, Prota, Prosem, KKTP (Kelas VII–IX) & default layout
- `auth.js` — Template manajemen akun lokal (`admin`, `mgmp`, `user`, `pengawas`) & registrasi fallback
- `supabase-config.js` — Konfigurasi URL & publishable key proyek Supabase (mode hybrid; sudah terhubung ke proyek aktif)
- `supabase-auth.js` — Integrasi login, registrasi email, **validasi token `getUser()`**, **proteksi sandi bocor (HaveIBeenPwned k-Anonymity, gratis)** & kebijakan sandi kuat (min. 8 karakter `A-Z`, `a-z`, `0-9`), **Lupa Password email otomatis**, deteksi *sign-out* lintas tab, dan pembaruan profil Supabase Auth (SDK dipin ke `@supabase/supabase-js@2.121.0`)
- Protected hash routing (`#/login`, `#/register`, `#/forgot`, `#/dashboard`, `#/cp`, `#/tp`, `#/atp`, `#/kktp`, `#/modul`, `#/prota`, `#/prosem`, `#/users`, `#/identitas`) dengan guard peran *fail-closed* di `app.js`
- `supabase-auth-setup.sql` — Schema `private`, helper anti-rekursi, index RLS, hak akses kolom, trigger perlindungan kolom sensitif, tabel `audit_logs`, & policy RLS lengkap untuk **seluruh 13 tabel**
- `supabase-workspace-sync.sql` — Kolom snapshot `workspaces.state_json JSONB`, baca publik terbatas `mgmp_units(id, nama)`, trigger `sync_profile_to_workspace`, & dukungan **Pengawas Global (`mgmp_id = 'all'`)** agar Pengawas dapat membaca seluruh file guru secara online lintas perangkat (tetap *Read-Only* penuh di PostgreSQL RLS)
- `supabase/functions/` — **Supabase Edge Functions** (operasi sensitif di server memakai `SUPABASE_SERVICE_ROLE_KEY`, tidak pernah di browser):
  - `auth-login-email` — login via username tanpa RPC publik (anti enumerasi email)
  - `password-reset-request` — kirim link reset email dengan pesan netral anti-enumerasi & allowlist origin
  - `admin-manage-user` — ubah peran/status/MGMP, kirim email reset atas nama Admin/MGMP, hapus akun (Master Admin only) + audit log
- `modul.js` — Generator Modul Ajar Pembelajaran Mendalam (8 DPL)
- `importer.js` — Pembaca otomatis file Word (`.docx`/`.doc`) & PDF
- `exporters.js` — Mesin ekspor `.docx`, `.xlsx` (berrumus) & CSS Layout Editor
- `schema.sql` — Skema PostgreSQL/Supabase Multi-Tenant + RLS (siap migrasi cloud)
- `app.js` — Logika utama aplikasi, isolasi workspace, CRUD, matriks Prosem & ekspor

## Mengaktifkan Supabase Auth (Online + Reset Password Email Otomatis)
Aplikasi ini berjalan dalam **mode hybrid**: tetap normal memakai `localStorage` selama Supabase belum dikonfigurasi, dan otomatis beralih ke **Supabase Auth** begitu `url` dan `anonKey` diisi.

1. Buat proyek gratis di [supabase.com](https://supabase.com).
2. Buka **SQL Editor** dan jalankan secara berurutan:
   - [`schema.sql`](./schema.sql)
   - [`supabase-auth-setup.sql`](./supabase-auth-setup.sql)
3. Buka **Authentication → URL Configuration**:
   - **Site URL:** `https://yarelkps123.github.io/siap-pak-smp/`
   - **Redirect URLs:** `https://yarelkps123.github.io/siap-pak-smp/**`
4. Buka **Project Settings → API**, salin **Project URL** dan **`anon` (publishable) key** ke [`supabase-config.js`](./supabase-config.js). *(Jangan pernah menaruh `service_role` key di kode browser!)*
5. Push ulang `supabase-config.js` ke GitHub Pages. Untuk pengiriman email rutin dalam jumlah banyak, pasang SMTP gratis (Brevo / Resend / Gmail App Password) pada **Authentication → SMTP Settings** di Supabase.
6. Daftar akun pertama melalui tombol **Daftar User Baru**, lalu promosikan menjadi Master Admin lewat SQL Editor:
   ```sql
   UPDATE public.profiles
   SET role = 'admin', mgmp_id = 'all'
   WHERE lower(email) = lower('email-admin-anda@domain.com');
   ```

## Catatan Penggunaan
- Semua perubahan otomatis tersimpan di `localStorage` browser perangkat Anda. Gunakan **Backup JSON** secara berkala untuk menyimpan arsip atau memindahkan data antar perangkat.
- Pembacaan `.docx` dan `.pdf` membutuhkan koneksi internet saat pertama kali memuat `mammoth.js` dan `pdf.js` dari CDN.
