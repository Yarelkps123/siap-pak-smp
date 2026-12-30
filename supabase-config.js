/* ============================================================
   SIAP-PAK-SMP — Konfigurasi Supabase Auth (Mode Hybrid)
   ------------------------------------------------------------
   Cara mengaktifkan Supabase Auth & Reset Password Email Otomatis:
   1. Buat proyek gratis di https://supabase.com
   2. Buka SQL Editor -> jalankan isi file `schema.sql`, lalu `supabase-auth-setup.sql`
   3. Buka Authentication -> URL Configuration:
      - Site URL: https://yarelkps123.github.io/siap-pak-smp/
      - Redirect URLs: https://yarelkps123.github.io/siap-pak-smp/**
   4. Buka Project Settings -> API:
      - Salin Project URL ke `url`
      - Salin anon (publishable) key ke `anonKey`
   5. Ubah `enabled` menjadi `true` (atau biarkan false — otomatis aktif
      bila `url` dan `anonKey` keduanya valid).

   PERINGATAN KEAMANAN:
   - HANYA gunakan kunci publik `anon` (publishable key).
   - JANGAN PERNAH menaruh `service_role` key di kode browser/GitHub!
   ============================================================ */

window.SIAP_SUPABASE_CONFIG = {
  enabled: true,
  url: "https://jvhzityqsinkrxybvjay.supabase.co",
  anonKey: "sb_publishable_mnq-p7zJmVeVoEOm4_KGNg_YAaXPFh4",
  redirectUrl: "" // Kosong = otomatis memakai URL aplikasi aktif
};
