-- ============================================================
-- SIAP-PAK-SMP — Skema Database Relasional Multi-Tenant
-- Target: PostgreSQL 15+ / Supabase (dengan Row-Level Security)
-- Arsitektur: Master Template Bank + Ruang Kerja Terisolasi per Guru (user_id)
-- ============================================================

-- 1. Pengaturan Global Aplikasi (Logo Aplikasi — Hanya Master Admin)
CREATE TABLE IF NOT EXISTS app_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  app_name TEXT NOT NULL DEFAULT 'SIAP-PAK-SMP',
  logo_aplikasi_url TEXT,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Wilayah / MGMP PAK SMP (Admin Lokal per Wilayah)
CREATE TABLE IF NOT EXISTS mgmp_units (
  id TEXT PRIMARY KEY, -- cth: 'mgmp-kapuas'
  nama TEXT NOT NULL,  -- cth: 'MGMP PAK SMP Kab. Kapuas'
  ketua_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Profil Pengguna (Terintegrasi dengan auth.users di Supabase)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  nama_lengkap TEXT NOT NULL,
  email TEXT UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'mgmp', 'user', 'pengawas')) DEFAULT 'user',
  mgmp_id TEXT REFERENCES mgmp_units(id) ON DELETE SET NULL,
  unit_tugas TEXT, -- Nama SMP / Sekolah tempat tugas
  foto_url TEXT,
  aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Ruang Kerja / Tenant per Guru atau Ketua MGMP (1 Master Bank + 1 Workspace per owner_id)
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  mgmp_id TEXT REFERENCES mgmp_units(id) ON DELETE SET NULL,
  unit_tugas TEXT,
  is_master BOOLEAN NOT NULL DEFAULT FALSE,
  cloned_from_master_at TIMESTAMPTZ,
  -- Identitas Sekolah & Kop Surat
  instansi TEXT NOT NULL DEFAULT 'PEMERINTAH KABUPATEN / KOTA',
  dinas TEXT NOT NULL DEFAULT 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
  sekolah TEXT NOT NULL,
  npsn CHAR(8),
  logo_dinas_url TEXT,
  logo_sekolah_url TEXT,
  alamat TEXT,
  tahun_ajaran TEXT NOT NULL DEFAULT '2026/2027',
  mapel TEXT NOT NULL DEFAULT 'Pendidikan Agama Kristen dan Budi Pekerti',
  alokasi_jp_minggu SMALLINT NOT NULL DEFAULT 2,
  p5_jp_minggu SMALLINT NOT NULL DEFAULT 1,
  kkm_default SMALLINT NOT NULL DEFAULT 75,
  kepala_sekolah TEXT,
  nip_kepsek TEXT,
  nama_guru TEXT,
  nip_guru TEXT,
  kota TEXT,
  tanggal_ttd TEXT,
  -- Layout Editor (Pengaturan Cetak & Ekspor)
  paper_size TEXT NOT NULL CHECK (paper_size IN ('A4', 'F4')) DEFAULT 'A4',
  orientation TEXT NOT NULL CHECK (orientation IN ('landscape', 'portrait')) DEFAULT 'landscape',
  margin_mm SMALLINT NOT NULL DEFAULT 12,
  font_family TEXT NOT NULL DEFAULT 'Calibri',
  font_size_pt NUMERIC(3,1) NOT NULL DEFAULT 9.5,
  kop_logo_mode TEXT NOT NULL CHECK (kop_logo_mode IN ('dinas-sekolah', 'sekolah', 'none')) DEFAULT 'dinas-sekolah',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, is_master)
);

-- 4. Capaian Pembelajaran (CP) per Workspace (Rasional + Umum)
CREATE TABLE IF NOT EXISTS cp_general (
  workspace_id UUID PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  regulasi TEXT NOT NULL,
  rasional TEXT NOT NULL,
  deskripsi_umum TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Elemen & Subelemen CP
CREATE TABLE IF NOT EXISTS cp_elements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kode TEXT NOT NULL,
  nama TEXT NOT NULL,
  ringkasan TEXT,
  urutan SMALLINT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS cp_subelements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  element_id UUID NOT NULL REFERENCES cp_elements(id) ON DELETE CASCADE,
  nama TEXT NOT NULL,
  rumusan_cp TEXT NOT NULL
);

-- 6. Tujuan Pembelajaran (TP) & Alur Tujuan Pembelajaran (ATP)
CREATE TABLE IF NOT EXISTS tp_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  element_id UUID REFERENCES cp_elements(id) ON DELETE SET NULL,
  subelemen_nama TEXT,
  grade SMALLINT NOT NULL CHECK (grade IN (7, 8, 9)),
  semester SMALLINT NOT NULL CHECK (semester IN (1, 2)),
  urutan SMALLINT NOT NULL DEFAULT 1,
  kode TEXT NOT NULL,
  bab TEXT NOT NULL,
  rumusan_tp TEXT NOT NULL,
  lingkup_materi TEXT,
  indikator TEXT,
  ayat_rujukan TEXT,
  dimensi_p5 TEXT,
  asesmen TEXT,
  sumber_belajar TEXT,
  alokasi_jp SMALLINT NOT NULL DEFAULT 4,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Kriteria Ketercapaian Tujuan Pembelajaran (KKTP) — 1:1 dengan TP
CREATE TABLE IF NOT EXISTS kktp_items (
  tp_id UUID PRIMARY KEY REFERENCES tp_items(id) ON DELETE CASCADE,
  rubrik_baru TEXT,
  rubrik_layak TEXT,
  rubrik_cakap TEXT,
  rubrik_mahir TEXT,
  deskripsi_kriteria JSONB NOT NULL DEFAULT '[]'::jsonb,
  interval_kkm SMALLINT NOT NULL DEFAULT 75,
  interval_b1 TEXT,
  interval_b2 TEXT,
  interval_b3 TEXT,
  interval_b4 TEXT
);

-- 8. Program Semester (Prosem): Status Pekan Efektif & Alokasi JP per TP
CREATE TABLE IF NOT EXISTS prosem_week_status (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  grade SMALLINT NOT NULL CHECK (grade IN (7, 8, 9)),
  semester SMALLINT NOT NULL CHECK (semester IN (1, 2)),
  week_key TEXT NOT NULL, -- cth: 'jul-1', 'agu-2'
  status TEXT NOT NULL CHECK (status IN ('efektif', 'sts', 'sas', 'us', 'libur')) DEFAULT 'efektif',
  PRIMARY KEY (workspace_id, grade, semester, week_key)
);

CREATE TABLE IF NOT EXISTS prosem_allocations (
  tp_id UUID NOT NULL REFERENCES tp_items(id) ON DELETE CASCADE,
  week_key TEXT NOT NULL,
  jp SMALLINT NOT NULL CHECK (jp >= 0),
  PRIMARY KEY (tp_id, week_key)
);

-- 9. Modul Ajar Pembelajaran Mendalam (Deep Learning) — 1:1 dengan TP
CREATE TABLE IF NOT EXISTS modul_ajar (
  tp_id UUID PRIMARY KEY REFERENCES tp_items(id) ON DELETE CASCADE,
  customized BOOLEAN NOT NULL DEFAULT FALSE,
  pertemuan SMALLINT NOT NULL DEFAULT 2,
  durasi_menit SMALLINT NOT NULL DEFAULT 160,
  topik_kontekstual TEXT,
  identifikasi_murid TEXT,
  analisis_materi TEXT,
  dpl_ids TEXT[] NOT NULL DEFAULT ARRAY['dpl1'],
  cp_teks TEXT,
  lintas_disiplin TEXT,
  praktik_pedagogis TEXT,
  kemitraan TEXT,
  lingkungan_belajar TEXT,
  pemanfaatan_digital TEXT,
  prinsip_aktif TEXT[] NOT NULL DEFAULT ARRAY['berkesadaran','bermakna','menggembirakan'],
  pertanyaan_pemantik TEXT,
  kegiatan_awal TEXT,
  langkah_memahami TEXT,
  langkah_mengaplikasi TEXT,
  langkah_merefleksi TEXT,
  kegiatan_penutup TEXT,
  asesmen_awal TEXT,
  asesmen_proses TEXT,
  asesmen_akhir TEXT,
  pengayaan_remedial TEXT,
  lkpd_ringkas TEXT,
  bahan_bacaan TEXT,
  refleksi_guru TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- Row-Level Security (Isolasi Data Multi-Tenant)
-- ============================================================
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE tp_items ENABLE ROW LEVEL SECURITY;

-- Semua user terautentikasi boleh membaca pengaturan global, hanya admin boleh mengubah
CREATE POLICY app_settings_read ON app_settings FOR SELECT USING (TRUE);
CREATE POLICY app_settings_admin_write ON app_settings FOR ALL
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin'));

-- Guru hanya dapat mengakses workspace miliknya sendiri (dan membaca master template untuk disalin)
-- Master Admin mengelola master template & melihat semua workspace
-- Ketua MGMP PAK SMP mengelola workspace miliknya & meninjau guru di mgmp_id yang sama
-- Pengawas hanya membaca (SELECT) semua guru di mgmp_id binaannya (filter per unit_tugas / nama guru)
CREATE POLICY workspaces_select ON workspaces FOR SELECT
  USING (
    is_master = TRUE
    OR owner_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'admin'
          OR (p.role IN ('mgmp', 'pengawas') AND (p.mgmp_id = workspaces.mgmp_id OR p.mgmp_id IS NULL))
        )
    )
  );

CREATE POLICY workspaces_modify ON workspaces FOR ALL
  USING (
    (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('user', 'mgmp')))
    OR (is_master = TRUE AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'admin'))
  );
