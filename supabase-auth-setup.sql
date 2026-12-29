-- ============================================================
-- SIAP-PAK-SMP — Setup Supabase Auth, Profil & RLS Anti-Rekursi
-- Jalankan di Supabase Dashboard -> SQL Editor (setelah schema.sql)
-- Aman dijalankan ulang (idempotent).
-- ============================================================

-- 1. Pastikan unit MGMP default & opsi 'all' (untuk Master Admin) tersedia
INSERT INTO public.mgmp_units (id, nama)
VALUES
  ('all', 'Semua Wilayah MGMP'),
  ('mgmp-kapuas', 'MGMP PAK SMP Kab. Kapuas')
ON CONFLICT (id) DO NOTHING;

-- 2. Pastikan kolom pendukung status sandi ada pada public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS password_updated_at DATE,
  ADD COLUMN IF NOT EXISTS reset_requested_at DATE;

-- 3. Hubungkan profiles.id ke auth.users(id) bila belum ada FK
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_id_auth_users_fkey'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_id_auth_users_fkey
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
EXCEPTION
  WHEN others THEN
    RAISE NOTICE 'Lewati penambahan FK profiles_id_auth_users_fkey: %', SQLERRM;
END $$;

-- 4. Fungsi helper SECURITY DEFINER (mencegah infinite recursion pada RLS profiles)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND aktif = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_mgmp()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT mgmp_id FROM public.profiles WHERE id = auth.uid() AND aktif = TRUE LIMIT 1;
$$;

-- 5. Helper lookup email dari username saat login (untuk form Login Username/Email)
-- Hanya mengembalikan email apabila username cocok dan akun aktif.
CREATE OR REPLACE FUNCTION public.resolve_email_by_username(p_username TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT email
  FROM public.profiles
  WHERE lower(username) = lower(trim(p_username))
    AND aktif = TRUE
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_email_by_username(TEXT) TO anon, authenticated;

-- 6. Trigger otomatis membuat baris public.profiles saat user daftar lewat Supabase Auth
-- Keamanan: pendaftaran mandiri HANYA diizinkan sebagai 'user' atau 'pengawas'
-- (tidak pernah bisa mendaftar sendiri sebagai 'admin' atau 'mgmp').
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_role TEXT := COALESCE(NEW.raw_user_meta_data->>'role', 'user');
  v_safe_role TEXT := CASE WHEN v_raw_role = 'pengawas' THEN 'pengawas' ELSE 'user' END;
  v_nama TEXT := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'nama'), ''), split_part(NEW.email, '@', 1));
  v_base_user TEXT := lower(regexp_replace(COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'username'), ''), split_part(NEW.email, '@', 1)), '\s+', '', 'g'));
  v_username TEXT;
  v_mgmp_nama TEXT := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'mgmp_nama'), ''), 'MGMP PAK SMP Kab. Kapuas');
  v_mgmp_id TEXT;
  v_sekolah TEXT := COALESCE(trim(NEW.raw_user_meta_data->>'sekolah'), '');
BEGIN
  -- Pastikan username unik
  v_username := CASE
    WHEN length(v_base_user) < 3 THEN 'user-' || substr(NEW.id::text, 1, 6)
    WHEN EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = v_base_user)
      THEN v_base_user || '-' || substr(NEW.id::text, 1, 4)
    ELSE v_base_user
  END;

  -- Slug wilayah MGMP dan pastikan barisnya ada di mgmp_units
  v_mgmp_id := regexp_replace(lower(v_mgmp_nama), '[^a-z0-9]+', '-', 'g');
  v_mgmp_id := trim(both '-' from v_mgmp_id);
  IF v_mgmp_id = '' THEN
    v_mgmp_id := 'mgmp-kapuas';
  ELSIF left(v_mgmp_id, 5) <> 'mgmp-' THEN
    v_mgmp_id := 'mgmp-' || v_mgmp_id;
  END IF;

  INSERT INTO public.mgmp_units (id, nama)
  VALUES (v_mgmp_id, v_mgmp_nama)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (
    id, username, nama_lengkap, email, role, mgmp_id, unit_tugas, aktif, password_updated_at
  )
  VALUES (
    NEW.id,
    v_username,
    v_nama,
    NEW.email,
    v_safe_role,
    v_mgmp_id,
    v_sekolah,
    TRUE,
    CURRENT_DATE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 7. Sinkronisasi email jika pengguna mengganti email di auth.users
CREATE OR REPLACE FUNCTION public.handle_user_email_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    UPDATE public.profiles SET email = NEW.email WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_email_updated();

-- 8. Row-Level Security (RLS) pada public.profiles & public.mgmp_units
ALTER TABLE public.mgmp_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mgmp_units_read ON public.mgmp_units;
CREATE POLICY mgmp_units_read ON public.mgmp_units
  FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS mgmp_units_admin_write ON public.mgmp_units;
CREATE POLICY mgmp_units_admin_write ON public.mgmp_units
  FOR ALL TO authenticated
  USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() IN ('mgmp', 'pengawas')
      AND (mgmp_id = public.current_user_mgmp() OR public.current_user_mgmp() IS NULL)
    )
  );

-- User hanya boleh mengubah profil dirinya sendiri (role/aktif/mgmp_id dilindungi via WITH CHECK)
DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = public.current_user_role()
    AND aktif = TRUE
    AND COALESCE(mgmp_id, '') = COALESCE(public.current_user_mgmp(), '')
  );

-- Admin dapat mengubah semua profil; Ketua MGMP hanya mengelola user/pengawas di wilayahnya
DROP POLICY IF EXISTS profiles_update_admin_mgmp ON public.profiles;
CREATE POLICY profiles_update_admin_mgmp ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'mgmp'
      AND mgmp_id = public.current_user_mgmp()
      AND role IN ('user', 'pengawas')
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'mgmp'
      AND mgmp_id = public.current_user_mgmp()
      AND role IN ('user', 'pengawas')
    )
  );

-- ============================================================
-- CATATAN PROMOSI AKUN PERTAMA MENJADI MASTER ADMIN:
-- 1. Daftar terlebih dahulu lewat halaman Login aplikasi dengan email Anda.
-- 2. Konfirmasi email (bila "Confirm email" aktif di Supabase Auth).
-- 3. Jalankan perintah ini (ganti email sesuai akun Anda):
--
--    UPDATE public.profiles
--    SET role = 'admin', mgmp_id = 'all'
--    WHERE lower(email) = lower('email-admin-anda@domain.com');
--
-- Untuk akun Ketua MGMP PAK SMP:
--    UPDATE public.profiles
--    SET role = 'mgmp', mgmp_id = 'mgmp-kapuas'
--    WHERE lower(email) = lower('email-mgmp-anda@domain.com');
-- ============================================================
