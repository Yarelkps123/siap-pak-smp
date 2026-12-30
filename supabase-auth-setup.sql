-- ============================================================
-- SIAP-PAK-SMP — Setup Lengkap Supabase Auth, Private Helpers,
-- Row Level Security (13 Tabel), Index RLS & Audit Log
-- Jalankan di Supabase Dashboard -> SQL Editor (SETELAH schema.sql)
-- Aman dijalankan ulang (idempotent).
-- ============================================================

-- ------------------------------------------------------------
-- 1. Schema Privat (TIDAK terekspos ke PostgREST / Data API)
-- ------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- ------------------------------------------------------------
-- 2. Pastikan data master unit MGMP & kolom pendukung tersedia
-- ------------------------------------------------------------
INSERT INTO public.mgmp_units (id, nama)
VALUES
  ('all', 'Semua Wilayah MGMP'),
  ('mgmp-kapuas', 'MGMP PAK SMP Kab. Kapuas')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS password_updated_at DATE,
  ADD COLUMN IF NOT EXISTS reset_requested_at DATE;

-- Tabel Audit Log (append-only, hanya ditulis oleh Edge Function / service_role)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Hubungkan profiles.id ke auth.users(id) bila belum ada FK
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
    RAISE NOTICE 'Lewati FK profiles_id_auth_users_fkey: %', SQLERRM;
END $$;

-- ------------------------------------------------------------
-- 3. Hapus fungsi RPC publik lama yang berisiko enumerasi email
--    (Lookup username saat login & reset kini dipindah ke Edge Function)
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.resolve_email_by_username(TEXT);
DROP FUNCTION IF EXISTS public.current_user_role();
DROP FUNCTION IF EXISTS public.current_user_mgmp();

-- ------------------------------------------------------------
-- 4. Index Kolom RLS & Foreign Key (Wajib agar RLS cepat)
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_role_aktif ON public.profiles (role, aktif);
CREATE INDEX IF NOT EXISTS idx_profiles_mgmp_id ON public.profiles (mgmp_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id ON public.workspaces (owner_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_mgmp_id ON public.workspaces (mgmp_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_is_master ON public.workspaces (is_master) WHERE is_master = TRUE;
CREATE INDEX IF NOT EXISTS idx_cp_elements_workspace_id ON public.cp_elements (workspace_id);
CREATE INDEX IF NOT EXISTS idx_cp_subelements_element_id ON public.cp_subelements (element_id);
CREATE INDEX IF NOT EXISTS idx_tp_items_workspace_grade ON public.tp_items (workspace_id, grade, semester);
CREATE INDEX IF NOT EXISTS idx_prosem_week_status_ws ON public.prosem_week_status (workspace_id, grade, semester);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs (actor_id);

-- ------------------------------------------------------------
-- 5. Fungsi Helper SECURITY DEFINER di Schema `private`
--    - Tidak dapat dipanggil langsung oleh `anon` / API publik
--    - Menggunakan SET search_path = '' dan nama tabel fully-qualified
--    - Selalu memeriksa (SELECT auth.uid())
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = (SELECT auth.uid())
    AND p.aktif = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.current_user_mgmp()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.mgmp_id
  FROM public.profiles p
  WHERE p.id = (SELECT auth.uid())
    AND p.aktif = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.can_read_workspace(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspaces w
    JOIN public.profiles p ON p.id = (SELECT auth.uid()) AND p.aktif = TRUE
    WHERE w.id = p_workspace_id
      AND (
        w.is_master = TRUE
        OR w.owner_id = (SELECT auth.uid())
        OR p.role = 'admin'
        OR (
          p.role IN ('mgmp', 'pengawas')
          AND (p.mgmp_id = w.mgmp_id OR p.mgmp_id = 'all' OR p.mgmp_id IS NULL)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.can_edit_workspace(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspaces w
    JOIN public.profiles p ON p.id = (SELECT auth.uid()) AND p.aktif = TRUE
    WHERE w.id = p_workspace_id
      AND (
        (w.owner_id = (SELECT auth.uid()) AND w.is_master = FALSE AND p.role IN ('user', 'mgmp'))
        OR (w.is_master = TRUE AND p.role = 'admin')
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.can_read_tp(p_tp_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tp_items t
    WHERE t.id = p_tp_id
      AND private.can_read_workspace(t.workspace_id)
  );
$$;

CREATE OR REPLACE FUNCTION private.can_edit_tp(p_tp_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tp_items t
    WHERE t.id = p_tp_id
      AND private.can_edit_workspace(t.workspace_id)
  );
$$;

-- Cabut eksekusi dari PUBLIC & anon; izinkan hanya authenticated (untuk evaluasi RLS)
REVOKE ALL ON FUNCTION private.current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.current_user_mgmp() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_workspace(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_edit_workspace(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_tp(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_edit_tp(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_mgmp() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_workspace(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_edit_workspace(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_tp(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_edit_tp(UUID) TO authenticated;

-- ------------------------------------------------------------
-- 6. Trigger Pembuatan Profil Otomatis & Perlindungan Kolom Sensitif
--    Pendaftaran mandiri HANYA diizinkan sebagai 'user' atau 'pengawas'.
--    Perubahan role / aktif / mgmp_id / hapus akun HANYA lewat Edge Function (service_role).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
  v_username := CASE
    WHEN length(v_base_user) < 3 THEN 'user-' || substr(NEW.id::text, 1, 6)
    WHEN EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = v_base_user)
      THEN v_base_user || '-' || substr(NEW.id::text, 1, 4)
    ELSE v_base_user
  END;

  v_mgmp_id := trim(both '-' from regexp_replace(lower(v_mgmp_nama), '[^a-z0-9]+', '-', 'g'));
  IF v_mgmp_id = '' OR v_mgmp_id = 'all' THEN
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
    NEW.id, v_username, v_nama, NEW.email, v_safe_role, v_mgmp_id, v_sekolah, TRUE, CURRENT_DATE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.handle_new_user();

CREATE OR REPLACE FUNCTION private.handle_user_email_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
  EXECUTE FUNCTION private.handle_user_email_updated();

-- Cegah klien (bahkan jika mengutak-atik API) mengubah kolom sensitif profiles
CREATE OR REPLACE FUNCTION private.protect_profile_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Hanya service_role / postgres (server Edge Function atau SQL Editor) boleh mengubah kolom sensitif
  IF COALESCE(NULLIF(current_setting('request.jwt.claims', TRUE), '')::jsonb->>'role', current_setting('request.jwt.claim.role', TRUE), '') IS DISTINCT FROM 'service_role'
     AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Kolom id tidak dapat diubah.';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Perubahan peran (role) hanya dapat dilakukan melalui server (Edge Function).';
    END IF;
    IF NEW.aktif IS DISTINCT FROM OLD.aktif THEN
      RAISE EXCEPTION 'Perubahan status aktif hanya dapat dilakukan melalui server (Edge Function).';
    END IF;
    IF NEW.mgmp_id IS DISTINCT FROM OLD.mgmp_id THEN
      RAISE EXCEPTION 'Perubahan wilayah MGMP hanya dapat dilakukan melalui server (Edge Function).';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Perubahan email harus melalui verifikasi Supabase Auth.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Kolom created_at tidak dapat diubah.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.protect_profile_columns();

-- ------------------------------------------------------------
-- 7. Hak Akses Schema & Kolom (Principle of Least Privilege)
-- ------------------------------------------------------------
REVOKE ALL ON TABLE public.app_settings FROM anon, authenticated;
GRANT SELECT (id, app_name, logo_aplikasi_url) ON TABLE public.app_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.app_settings TO authenticated;

REVOKE ALL ON TABLE public.audit_logs FROM anon, authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

REVOKE ALL ON TABLE public.mgmp_units FROM anon;
REVOKE ALL ON TABLE public.profiles FROM anon;
REVOKE ALL ON TABLE public.workspaces FROM anon;
REVOKE ALL ON TABLE public.cp_general FROM anon;
REVOKE ALL ON TABLE public.cp_elements FROM anon;
REVOKE ALL ON TABLE public.cp_subelements FROM anon;
REVOKE ALL ON TABLE public.tp_items FROM anon;
REVOKE ALL ON TABLE public.kktp_items FROM anon;
REVOKE ALL ON TABLE public.prosem_week_status FROM anon;
REVOKE ALL ON TABLE public.prosem_allocations FROM anon;
REVOKE ALL ON TABLE public.modul_ajar FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.mgmp_units,
  public.workspaces,
  public.cp_general,
  public.cp_elements,
  public.cp_subelements,
  public.tp_items,
  public.kktp_items,
  public.prosem_week_status,
  public.prosem_allocations,
  public.modul_ajar
TO authenticated;

GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;

-- ------------------------------------------------------------
-- 8. AKTIFKAN ROW LEVEL SECURITY (RLS) DI SELURUH 13 TABEL
-- ------------------------------------------------------------
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mgmp_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_general ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_elements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_subelements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tp_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kktp_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prosem_week_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prosem_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modul_ajar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 9. POLICY RLS LENGKAP PER TABEL & PER OPERASI
--    (Selalu gunakan `TO authenticated`, `(SELECT auth.uid())`,
--     serta `USING` + `WITH CHECK` pada setiap UPDATE.)
-- ============================================================

-- [1/13] app_settings (Logo Aplikasi global — publik baca kolom logo, hanya admin ubah)
DROP POLICY IF EXISTS app_settings_read ON public.app_settings;
DROP POLICY IF EXISTS app_settings_admin_write ON public.app_settings;
DROP POLICY IF EXISTS app_settings_select ON public.app_settings;
DROP POLICY IF EXISTS app_settings_insert_admin ON public.app_settings;
DROP POLICY IF EXISTS app_settings_update_admin ON public.app_settings;
DROP POLICY IF EXISTS app_settings_delete_admin ON public.app_settings;

CREATE POLICY app_settings_select ON public.app_settings
  FOR SELECT TO anon, authenticated
  USING (TRUE);

CREATE POLICY app_settings_insert_admin ON public.app_settings
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.current_user_role()) = 'admin');

CREATE POLICY app_settings_update_admin ON public.app_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.current_user_role()) = 'admin')
  WITH CHECK ((SELECT private.current_user_role()) = 'admin');

CREATE POLICY app_settings_delete_admin ON public.app_settings
  FOR DELETE TO authenticated
  USING ((SELECT private.current_user_role()) = 'admin');

-- [2/13] mgmp_units (Wilayah MGMP — semua user login baca, hanya admin kelola)
DROP POLICY IF EXISTS mgmp_units_read ON public.mgmp_units;
DROP POLICY IF EXISTS mgmp_units_admin_write ON public.mgmp_units;
DROP POLICY IF EXISTS mgmp_units_select ON public.mgmp_units;
DROP POLICY IF EXISTS mgmp_units_insert_admin ON public.mgmp_units;
DROP POLICY IF EXISTS mgmp_units_update_admin ON public.mgmp_units;
DROP POLICY IF EXISTS mgmp_units_delete_admin ON public.mgmp_units;

CREATE POLICY mgmp_units_select ON public.mgmp_units
  FOR SELECT TO authenticated
  USING ((SELECT private.current_user_role()) IS NOT NULL);

CREATE POLICY mgmp_units_insert_admin ON public.mgmp_units
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.current_user_role()) = 'admin');

CREATE POLICY mgmp_units_update_admin ON public.mgmp_units
  FOR UPDATE TO authenticated
  USING ((SELECT private.current_user_role()) = 'admin')
  WITH CHECK ((SELECT private.current_user_role()) = 'admin');

CREATE POLICY mgmp_units_delete_admin ON public.mgmp_units
  FOR DELETE TO authenticated
  USING ((SELECT private.current_user_role()) = 'admin');

-- [3/13] profiles (Isolasi peran & wilayah; perubahan role/status/hapus via Edge Function)
DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
DROP POLICY IF EXISTS profiles_update_admin_mgmp ON public.profiles;
DROP POLICY IF EXISTS profiles_select ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;

CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (SELECT private.current_user_role()) = 'admin'
    OR (
      (SELECT private.current_user_role()) IN ('mgmp', 'pengawas')
      AND (
        mgmp_id = (SELECT private.current_user_mgmp())
        OR (SELECT private.current_user_mgmp()) = 'all'
        OR (SELECT private.current_user_mgmp()) IS NULL
      )
    )
  );

-- User hanya boleh mengubah profil dirinya sendiri (kolom sensitif juga dikunci trigger)
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) AND aktif = TRUE)
  WITH CHECK (
    id = (SELECT auth.uid())
    AND aktif = TRUE
    AND role = (SELECT private.current_user_role())
    AND COALESCE(mgmp_id, '') = COALESCE((SELECT private.current_user_mgmp()), '')
  );

-- [4/13] workspaces (Multi-Tenant: Master Template + Ruang Kerja Pribadi)
DROP POLICY IF EXISTS workspaces_select ON public.workspaces;
DROP POLICY IF EXISTS workspaces_modify ON public.workspaces;
DROP POLICY IF EXISTS workspaces_insert ON public.workspaces;
DROP POLICY IF EXISTS workspaces_update ON public.workspaces;
DROP POLICY IF EXISTS workspaces_delete ON public.workspaces;

CREATE POLICY workspaces_select ON public.workspaces
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_workspace(id)));

CREATE POLICY workspaces_insert ON public.workspaces
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      owner_id = (SELECT auth.uid())
      AND is_master = FALSE
      AND (SELECT private.current_user_role()) IN ('user', 'mgmp')
    )
    OR (
      is_master = TRUE
      AND (SELECT private.current_user_role()) = 'admin'
    )
  );

CREATE POLICY workspaces_update ON public.workspaces
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_workspace(id)))
  WITH CHECK (
    (
      owner_id = (SELECT auth.uid())
      AND is_master = FALSE
      AND (SELECT private.current_user_role()) IN ('user', 'mgmp')
    )
    OR (
      is_master = TRUE
      AND (SELECT private.current_user_role()) = 'admin'
    )
  );

CREATE POLICY workspaces_delete ON public.workspaces
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_workspace(id)));

-- [5/13] cp_general
DROP POLICY IF EXISTS cp_general_select ON public.cp_general;
DROP POLICY IF EXISTS cp_general_insert ON public.cp_general;
DROP POLICY IF EXISTS cp_general_update ON public.cp_general;
DROP POLICY IF EXISTS cp_general_delete ON public.cp_general;

CREATE POLICY cp_general_select ON public.cp_general
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_workspace(workspace_id)));

CREATE POLICY cp_general_insert ON public.cp_general
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY cp_general_update ON public.cp_general
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)))
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY cp_general_delete ON public.cp_general
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)));

-- [6/13] cp_elements
DROP POLICY IF EXISTS cp_elements_select ON public.cp_elements;
DROP POLICY IF EXISTS cp_elements_insert ON public.cp_elements;
DROP POLICY IF EXISTS cp_elements_update ON public.cp_elements;
DROP POLICY IF EXISTS cp_elements_delete ON public.cp_elements;

CREATE POLICY cp_elements_select ON public.cp_elements
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_workspace(workspace_id)));

CREATE POLICY cp_elements_insert ON public.cp_elements
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY cp_elements_update ON public.cp_elements
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)))
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY cp_elements_delete ON public.cp_elements
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)));

-- [7/13] cp_subelements (mengikuti cp_elements -> workspace)
DROP POLICY IF EXISTS cp_subelements_select ON public.cp_subelements;
DROP POLICY IF EXISTS cp_subelements_insert ON public.cp_subelements;
DROP POLICY IF EXISTS cp_subelements_update ON public.cp_subelements;
DROP POLICY IF EXISTS cp_subelements_delete ON public.cp_subelements;

CREATE POLICY cp_subelements_select ON public.cp_subelements
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.cp_elements e
    WHERE e.id = cp_subelements.element_id
      AND private.can_read_workspace(e.workspace_id)
  ));

CREATE POLICY cp_subelements_insert ON public.cp_subelements
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.cp_elements e
    WHERE e.id = cp_subelements.element_id
      AND private.can_edit_workspace(e.workspace_id)
  ));

CREATE POLICY cp_subelements_update ON public.cp_subelements
  FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.cp_elements e
    WHERE e.id = cp_subelements.element_id
      AND private.can_edit_workspace(e.workspace_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.cp_elements e
    WHERE e.id = cp_subelements.element_id
      AND private.can_edit_workspace(e.workspace_id)
  ));

CREATE POLICY cp_subelements_delete ON public.cp_subelements
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.cp_elements e
    WHERE e.id = cp_subelements.element_id
      AND private.can_edit_workspace(e.workspace_id)
  ));

-- [8/13] tp_items (TP & ATP)
DROP POLICY IF EXISTS tp_items_select ON public.tp_items;
DROP POLICY IF EXISTS tp_items_insert ON public.tp_items;
DROP POLICY IF EXISTS tp_items_update ON public.tp_items;
DROP POLICY IF EXISTS tp_items_delete ON public.tp_items;

CREATE POLICY tp_items_select ON public.tp_items
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_workspace(workspace_id)));

CREATE POLICY tp_items_insert ON public.tp_items
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY tp_items_update ON public.tp_items
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)))
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY tp_items_delete ON public.tp_items
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)));

-- [9/13] kktp_items (1:1 dengan tp_items)
DROP POLICY IF EXISTS kktp_items_select ON public.kktp_items;
DROP POLICY IF EXISTS kktp_items_insert ON public.kktp_items;
DROP POLICY IF EXISTS kktp_items_update ON public.kktp_items;
DROP POLICY IF EXISTS kktp_items_delete ON public.kktp_items;

CREATE POLICY kktp_items_select ON public.kktp_items
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_tp(tp_id)));

CREATE POLICY kktp_items_insert ON public.kktp_items
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_edit_tp(tp_id)));

CREATE POLICY kktp_items_update ON public.kktp_items
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_tp(tp_id)))
  WITH CHECK ((SELECT private.can_edit_tp(tp_id)));

CREATE POLICY kktp_items_delete ON public.kktp_items
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_tp(tp_id)));

-- [10/13] prosem_week_status
DROP POLICY IF EXISTS prosem_week_status_select ON public.prosem_week_status;
DROP POLICY IF EXISTS prosem_week_status_insert ON public.prosem_week_status;
DROP POLICY IF EXISTS prosem_week_status_update ON public.prosem_week_status;
DROP POLICY IF EXISTS prosem_week_status_delete ON public.prosem_week_status;

CREATE POLICY prosem_week_status_select ON public.prosem_week_status
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_workspace(workspace_id)));

CREATE POLICY prosem_week_status_insert ON public.prosem_week_status
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY prosem_week_status_update ON public.prosem_week_status
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)))
  WITH CHECK ((SELECT private.can_edit_workspace(workspace_id)));

CREATE POLICY prosem_week_status_delete ON public.prosem_week_status
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_workspace(workspace_id)));

-- [11/13] prosem_allocations (mengikuti tp_items)
DROP POLICY IF EXISTS prosem_allocations_select ON public.prosem_allocations;
DROP POLICY IF EXISTS prosem_allocations_insert ON public.prosem_allocations;
DROP POLICY IF EXISTS prosem_allocations_update ON public.prosem_allocations;
DROP POLICY IF EXISTS prosem_allocations_delete ON public.prosem_allocations;

CREATE POLICY prosem_allocations_select ON public.prosem_allocations
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_tp(tp_id)));

CREATE POLICY prosem_allocations_insert ON public.prosem_allocations
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_edit_tp(tp_id)));

CREATE POLICY prosem_allocations_update ON public.prosem_allocations
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_tp(tp_id)))
  WITH CHECK ((SELECT private.can_edit_tp(tp_id)));

CREATE POLICY prosem_allocations_delete ON public.prosem_allocations
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_tp(tp_id)));

-- [12/13] modul_ajar (1:1 dengan tp_items)
DROP POLICY IF EXISTS modul_ajar_select ON public.modul_ajar;
DROP POLICY IF EXISTS modul_ajar_insert ON public.modul_ajar;
DROP POLICY IF EXISTS modul_ajar_update ON public.modul_ajar;
DROP POLICY IF EXISTS modul_ajar_delete ON public.modul_ajar;

CREATE POLICY modul_ajar_select ON public.modul_ajar
  FOR SELECT TO authenticated
  USING ((SELECT private.can_read_tp(tp_id)));

CREATE POLICY modul_ajar_insert ON public.modul_ajar
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.can_edit_tp(tp_id)));

CREATE POLICY modul_ajar_update ON public.modul_ajar
  FOR UPDATE TO authenticated
  USING ((SELECT private.can_edit_tp(tp_id)))
  WITH CHECK ((SELECT private.can_edit_tp(tp_id)));

CREATE POLICY modul_ajar_delete ON public.modul_ajar
  FOR DELETE TO authenticated
  USING ((SELECT private.can_edit_tp(tp_id)));

-- [13/13] audit_logs (Hanya Master Admin boleh membaca; tulis hanya dari Edge Function / service_role)
DROP POLICY IF EXISTS audit_logs_select_admin ON public.audit_logs;
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING ((SELECT private.current_user_role()) = 'admin');

-- ============================================================
-- CATATAN PROMOSI AKUN PERTAMA MENJADI MASTER ADMIN:
--   UPDATE public.profiles
--   SET role = 'admin', mgmp_id = 'all'
--   WHERE lower(email) = lower('email-admin-anda@domain.com');
--
-- CATATAN PROMOSI KETUA MGMP PAK SMP:
--   UPDATE public.profiles
--   SET role = 'mgmp', mgmp_id = 'mgmp-kapuas'
--   WHERE lower(email) = lower('email-mgmp-anda@domain.com');
-- ============================================================
