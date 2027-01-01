-- ============================================================
-- SIAP-PAK-SMP — Sinkronisasi Cloud Workspace & Akses Pengawas
-- Jalankan di Supabase Dashboard -> SQL Editor (SETELAH supabase-auth-setup.sql)
-- Aman dijalankan ulang (idempotent).
-- ============================================================

-- 1. Kolom snapshot JSONB atomik di public.workspaces
--    Menyimpan seluruh perangkat ajar guru (CP, TP, ATP, KKTP, Modul Ajar,
--    Prota, Prosem, Identitas Sekolah, Logo Dinas/Sekolah, Layout Editor)
--    agar Pengawas/Ketua MGMP/Master Admin dapat membaca secara online lintas perangkat.
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS state_json JSONB;

-- Pastikan hanya ada 1 baris Master Template baku
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_single_master
  ON public.workspaces (is_master)
  WHERE is_master = TRUE;

-- 2. Buka akses baca PUBLIK KHUSUS kolom non-PII (id, nama) pada mgmp_units
--    (tidak termasuk 'all' dan menyembunyikan ketua_id) agar form Daftar User Baru
--    menampilkan dropdown Wilayah MGMP tanpa salah ketik.
REVOKE ALL ON TABLE public.mgmp_units FROM anon;
GRANT SELECT (id, nama) ON TABLE public.mgmp_units TO anon;

DROP POLICY IF EXISTS mgmp_units_public_read ON public.mgmp_units;
CREATE POLICY mgmp_units_public_read ON public.mgmp_units
  FOR SELECT TO anon
  USING (id <> 'all');

-- 3. Pastikan fungsi helper baca/edit workspace mendukung Pengawas Global (mgmp_id = 'all')
--    dan mengunci total hak tulis Pengawas (Read-Only penuh di server PostgreSQL).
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

-- 4. Pastikan trigger updated_at otomatis diperbarui saat guru menyimpan
CREATE OR REPLACE FUNCTION private.touch_workspace_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON public.workspaces;
CREATE TRIGGER trg_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_workspace_updated_at();

-- 5. Sinkronisasi otomatis mgmp_id & unit_tugas workspace saat profil guru diperbarui
CREATE OR REPLACE FUNCTION private.sync_profile_to_workspace()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.mgmp_id IS DISTINCT FROM OLD.mgmp_id OR NEW.unit_tugas IS DISTINCT FROM OLD.unit_tugas THEN
    UPDATE public.workspaces
    SET mgmp_id = NEW.mgmp_id,
        unit_tugas = NEW.unit_tugas
    WHERE owner_id = NEW.id
      AND is_master = FALSE;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_to_workspace ON public.profiles;
CREATE TRIGGER trg_sync_profile_to_workspace
  AFTER UPDATE OF mgmp_id, unit_tugas ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION private.sync_profile_to_workspace();

-- 6. Pastikan anon tetap tidak bisa menyentuh workspaces sama sekali
REVOKE ALL ON TABLE public.workspaces FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.workspaces TO authenticated;
