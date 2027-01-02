/* ============================================================
   SIAP-PAK-SMP — Main Application Logic
   Single-page app with template auth (User & Master Admin),
   localStorage persistence, full CRUD, Word/PDF auto-reader,
   ATP ordering, 3-mode KKTP, Prota, interactive Prosem grid,
   and Print/PDF, Word (.doc), Excel (.xls), JSON exports.
   ============================================================ */

(function () {
  const APP_CONFIG_KEY = "siap_pak_smp_app_config_v1";
  const MASTER_KEY = "siap_pak_smp_master_v1";
  const WS_PREFIX = "siap_pak_smp_ws_";
  const LEGACY_KEYS = ["siap_pak_smp_state_v1", "sipak_smp_state_v1"];

  const PAGE_META = {
    dashboard: { title: "Beranda", crumb: "SIAP-PAK-SMP • Administrasi PAK & Budi Pekerti • Fase D (Kelas VII, VIII, IX)" },
    cp:        { title: "Capaian Pembelajaran (CP)", crumb: "BSKAP No. 032/H/KR/2024 • Fase D • 4 Elemen & 10 Subelemen" },
    tp:        { title: "Tujuan Pembelajaran (TP)", crumb: "Kelola TP per Kelas, Semester, Elemen, dan Alokasi JP" },
    atp:       { title: "Alur Tujuan Pembelajaran (ATP)", crumb: "Pengurutan Alur TP, Indikator, Asesmen, dan Akumulasi JP" },
    kktp:      { title: "KKTP (Kriteria Ketercapaian)", crumb: "Rubrik 4 Level, Deskripsi Kriteria, dan Interval Nilai" },
    modul:     { title: "Modul Ajar (Pembelajaran Mendalam)", crumb: "Format Terbaru Kemendikdasmen • 8 DPL • Memahami, Mengaplikasi, Merefleksi" },
    prota:     { title: "Program Tahunan (Prota)", crumb: "Pemetaan Otomatis Tujuan Pembelajaran & Alokasi Waktu Tahunan" },
    prosem:    { title: "Program Semester (Prosem)", crumb: "Matriks Distribusi Pekan Efektif & JP per Semester" },
    users:     { title: "Kelola Pengguna", crumb: "Panel Master Admin • Multi-Tenant Guru, Pengawas & Master Admin" },
    identitas: { title: "Identitas Sekolah & Tampilan", crumb: "Kop Surat, Logo Dinas/Sekolah, Foto Pengguna & Layout Cetak" }
  };

  const GRADE_ROMAN = { 7: "VII", 8: "VIII", 9: "IX" };
  const WEEK_STATUS_LABELS = {
    efektif: { label: "Efektif", short: "", cls: "efektif" },
    sts:     { label: "STS", short: "STS", cls: "sts" },
    sas:     { label: "SAS/SAT", short: "SAS", cls: "sas" },
    us:      { label: "Ujian Skl", short: "US", cls: "us" },
    libur:   { label: "Libur/Non", short: "LBR", cls: "libur" }
  };
  const WEEK_STATUS_ORDER = ["efektif", "sts", "sas", "us", "libur"];

  // UI state
  const ui = {
    page: "dashboard",
    grade: 7,
    semester: 1,
    tpSemesterFilter: "all",
    tpElemenFilter: "all",
    tpSearch: "",
    cpElemenFilter: "all",
    cpSearch: "",
    kktpMode: "rubrik", // 'rubrik' | 'deskripsi' | 'interval'
    kktpSemesterFilter: "all",
    modulTpId: null,
    modulTab: "preview", // 'preview' | 'edit'
    modulSemesterFilter: "all",
    modulSearch: "",
    prosemShowCalendar: false
  };

  let appConfig = loadAppConfig();
  let state = loadMasterTemplate();
  let currentSession = null;
  let activeWorkspaceId = "master"; // 'master' | <userId>
  let activeUnitFilter = "all"; // 'all' | <sekolah>
  let selectedLoginRole = "user";
  let authScreenMode = "login"; // 'login' | 'register' | 'forgot'
  let modalLocked = false;
  let pendingRoute = null;
  let cloudSyncStatus = "idle"; // 'idle' | 'local' | 'saving' | 'synced' | 'needs-sql' | 'error'
  let cloudSyncNote = "";
  let cloudSaveTimer = null;
  let cloudSchemaReady = true;
  let pendingSlideImgIdx = null;

  // Protected Route Registry (fail-closed role-based access control)
  const PUBLIC_AUTH_ROUTES = ["login", "register", "forgot"];
  const ROUTE_PERMISSIONS = {
    dashboard: ["admin", "mgmp", "user", "pengawas"],
    cp:        ["admin", "mgmp", "user", "pengawas"],
    tp:        ["admin", "mgmp", "user", "pengawas"],
    atp:       ["admin", "mgmp", "user", "pengawas"],
    kktp:      ["admin", "mgmp", "user", "pengawas"],
    modul:     ["admin", "mgmp", "user", "pengawas"],
    prota:     ["admin", "mgmp", "user", "pengawas"],
    prosem:    ["admin", "mgmp", "user", "pengawas"],
    users:     ["admin", "mgmp"],
    identitas: ["admin", "mgmp", "user"]
  };

  function hasAuthUrlCallback() {
    if (window.SIAP_SUPA && typeof window.SIAP_SUPA.hasAuthCallbackUrl === "function") {
      return window.SIAP_SUPA.hasAuthCallbackUrl();
    }
    const h = String(window.location.hash || "");
    return h.includes("access_token=") || h.includes("type=recovery") || h.includes("type=signup");
  }

  function parseHashRoute() {
    if (hasAuthUrlCallback()) return null;
    const raw = String(window.location.hash || "").replace(/^#\/?/, "").split("?")[0].trim().toLowerCase();
    if (!raw) return null;
    if (PUBLIC_AUTH_ROUTES.includes(raw)) return raw;
    if (Object.prototype.hasOwnProperty.call(ROUTE_PERMISSIONS, raw)) return raw;
    return null;
  }

  function syncHashRoute(route) {
    if (!route || hasAuthUrlCallback()) return;
    const targetHash = `#/${route}`;
    if (window.location.hash !== targetHash && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search + targetHash);
    }
  }

  function canAccessRoute(page) {
    if (!currentSession || !currentSession.role) return false;
    const allowed = ROUTE_PERMISSIONS[page];
    return Array.isArray(allowed) && allowed.includes(currentSession.role);
  }

  function isAdmin() {
    return !!(currentSession && currentSession.role === "admin");
  }

  function isMgmp() {
    return !!(currentSession && currentSession.role === "mgmp");
  }

  function isPengawas() {
    return !!(currentSession && currentSession.role === "pengawas");
  }

  function canManageUsers() {
    return isAdmin() || isMgmp();
  }

  function canAccessBackup() {
    return isAdmin() || isMgmp();
  }

  function getOwnWorkspaceId() {
    if (!currentSession) return "master";
    return isAdmin() ? "master" : currentSession.userId;
  }

  function isViewingOtherTenant() {
    if (!currentSession) return false;
    if (isPengawas()) return true;
    return activeWorkspaceId !== getOwnWorkspaceId();
  }

  function blockIfPengawas(actionLabel) {
    if (isPengawas()) {
      showToast(`Akses ditolak: Akun Pengawas hanya dapat membaca (${actionLabel || "tidak diizinkan"}).`);
      return true;
    }
    if (activeWorkspaceId !== getOwnWorkspaceId()) {
      const targetName = isAdmin() ? "Master Template" : "Ruang Kerja MGMP Saya";
      showToast(`Sedang meninjau ruang kerja guru (Baca Saja). Kembali ke ${targetName} untuk mengedit.`);
      return true;
    }
    return false;
  }

  function isSupaActive() {
    return !!(window.SIAP_SUPA && window.SIAP_SUPA.isActive());
  }

  function getAllUsersList() {
    if (isSupaActive()) return window.SIAP_SUPA.getCachedUsers();
    return window.SIAP_AUTH ? window.SIAP_AUTH.loadUsers() : [];
  }

  function getActiveSessionObj() {
    if (isSupaActive()) return window.SIAP_SUPA.getSession();
    return window.SIAP_AUTH ? window.SIAP_AUTH.getSession() : null;
  }

  function getVisibleGurusInScope() {
    const allUsers = getAllUsersList();
    const gurus = allUsers.filter(u => u.role === "user");
    if (isAdmin()) return gurus;
    if (isMgmp() && currentSession) {
      return gurus.filter(u => u.mgmpId === currentSession.mgmpId);
    }
    if (isPengawas() && currentSession) {
      // Pengawas can read-only all gurus/users inside their assigned MGMP (or all if 'all')
      if (!currentSession.mgmpId || currentSession.mgmpId === "all") return gurus;
      return gurus.filter(u => u.mgmpId === currentSession.mgmpId);
    }
    return [];
  }

  // ==================== MULTI-TENANT STORAGE ENGINE ====================
  function ensureStateShape(obj) {
    if (!obj) return window.SIPAK_DATA.buildDefaultState();
    if (!obj.layout) obj.layout = { ...window.SIPAK_DATA.DEFAULT_LAYOUT };
    if (!obj.identity) obj.identity = { ...window.SIPAK_DATA.DEFAULT_IDENTITY };
    if (obj.identity.logoDinas === undefined) obj.identity.logoDinas = "";
    if (obj.identity.logoSekolah === undefined) obj.identity.logoSekolah = "";
    if (!obj.meta) obj.meta = { source: "master", clonedAt: null, updatedAt: new Date().toISOString().slice(0, 10) };
    return obj;
  }

  function loadAppConfig() {
    try {
      const raw = localStorage.getItem(APP_CONFIG_KEY);
      if (raw) return JSON.parse(raw);
      // Migrate existing logoAplikasi from legacy key if present
      for (const lk of LEGACY_KEYS) {
        const lRaw = localStorage.getItem(lk);
        if (lRaw) {
          const parsed = JSON.parse(lRaw);
          if (parsed && parsed.identity && parsed.identity.logoAplikasi) {
            const cfg = { logoAplikasi: parsed.identity.logoAplikasi };
            localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(cfg));
            return cfg;
          }
        }
      }
    } catch (e) {}
    return { logoAplikasi: "" };
  }

  function saveAppConfig(toastMsg) {
    try {
      localStorage.setItem(APP_CONFIG_KEY, JSON.stringify(appConfig));
    } catch (e) {
      console.warn("Gagal menyimpan konfigurasi aplikasi:", e);
    }
    syncBrandLogos();
    if (toastMsg) showToast(toastMsg);
    if (isSupaActive() && !isPengawas() && activeWorkspaceId === getOwnWorkspaceId()) {
      scheduleCloudSave();
    }
  }

  function renderCloudStatusPill() {
    if (!isSupaActive()) {
      return `<span class="cloud-sync-pill is-local" title="Data tersimpan di browser perangkat ini">Lokal</span>`;
    }
    if (cloudSyncStatus === "saving") {
      return `<span class="cloud-sync-pill is-saving" title="Menyinkronkan ke database Supabase">↻ Menyimpan...</span>`;
    }
    if (cloudSyncStatus === "synced") {
      return `<span class="cloud-sync-pill is-synced" title="${esc(cloudSyncNote || "Tersinkron ke Supabase Cloud")}">☁ Tersinkron</span>`;
    }
    if (cloudSyncStatus === "needs-sql") {
      return `<span class="cloud-sync-pill is-warn" title="${esc(cloudSyncNote || "Jalankan supabase-workspace-sync.sql di Supabase SQL Editor")}">⚠ Perlu SQL Sync</span>`;
    }
    if (cloudSyncStatus === "error") {
      return `<span class="cloud-sync-pill is-warn" title="${esc(cloudSyncNote || "Gagal sinkronisasi ke cloud")}">⚠ Belum Tersinkron</span>`;
    }
    return `<span class="cloud-sync-pill is-local" title="${esc(cloudSyncNote || "Belum disimpan ke cloud")}">☁ Cloud Siap</span>`;
  }

  function scheduleCloudSave() {
    if (!isSupaActive() || isPengawas() || activeWorkspaceId !== getOwnWorkspaceId()) return;
    if (!cloudSchemaReady) return;
    cloudSyncStatus = "saving";
    if (cloudSaveTimer) clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(() => {
      syncActiveWorkspaceToCloud(false);
    }, 1500);
    const bar = document.getElementById("workspaceBar");
    if (bar && bar.style.display !== "none") {
      const oldPill = bar.querySelector(".cloud-sync-pill");
      if (oldPill) oldPill.outerHTML = renderCloudStatusPill();
    }
  }

  async function syncActiveWorkspaceToCloud(showFeedback) {
    if (!isSupaActive() || isPengawas() || activeWorkspaceId !== getOwnWorkspaceId()) return;
    const isMaster = isAdmin() && activeWorkspaceId === "master";
    cloudSyncStatus = "saving";
    const bar = document.getElementById("workspaceBar");
    if (bar) {
      const oldPill = bar.querySelector(".cloud-sync-pill");
      if (oldPill) oldPill.outerHTML = renderCloudStatusPill();
    }
    const res = await window.SIAP_SUPA.saveCloudWorkspace(isMaster, state);
    if (res.ok) {
      cloudSchemaReady = true;
      cloudSyncStatus = "synced";
      cloudSyncNote = "Tersimpan di Supabase Cloud (" + new Date(res.updatedAt || Date.now()).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + ")";
      if (showFeedback) showToast("Perangkat ajar berhasil disimpan ke Supabase Cloud.");
    } else if (res.schemaReady === false) {
      cloudSchemaReady = false;
      cloudSyncStatus = "needs-sql";
      cloudSyncNote = res.message || "Jalankan supabase-workspace-sync.sql di Supabase SQL Editor.";
      if (showFeedback) showToast(cloudSyncNote);
    } else {
      cloudSyncStatus = "error";
      cloudSyncNote = res.message || "Gagal menyimpan ke Supabase Cloud.";
      if (showFeedback) showToast(cloudSyncNote);
    }
    renderWorkspaceBar();
  }

  async function pullWorkspaceFromCloud(wsId, showFeedback) {
    if (!isSupaActive()) return false;
    const res = await window.SIAP_SUPA.fetchCloudWorkspace(wsId);
    if (!res.ok) {
      if (res.schemaReady === false) {
        cloudSchemaReady = false;
        cloudSyncStatus = "needs-sql";
        cloudSyncNote = res.message;
      } else {
        cloudSyncStatus = "error";
        cloudSyncNote = res.message || "Gagal memuat dari cloud.";
      }
      if (showFeedback) showToast(cloudSyncNote);
      renderWorkspaceBar();
      return false;
    }
    cloudSchemaReady = true;
    if (res.data && res.data.tpList && res.data.elemen && res.data.identity) {
      state = ensureStateShape(res.data);
      // Simpan salinan lokal untuk pemilik (bukan Pengawas — agar tidak ada cache data guru di browser Pengawas)
      if (!isPengawas() && activeWorkspaceId === getOwnWorkspaceId()) {
        const key = (isAdmin() && wsId === "master") ? MASTER_KEY : (WS_PREFIX + wsId);
        try { localStorage.setItem(key, JSON.stringify(state)); } catch (e) {}
      }
      cloudSyncStatus = "synced";
      cloudSyncNote = "Dimuat dari Supabase Cloud" + (res.updatedAt ? ` (${new Date(res.updatedAt).toLocaleDateString("id-ID")})` : "");
      if (window.SIAP_EXPORT) window.SIAP_EXPORT.applyPrintLayoutCss(state);
      if (showFeedback) showToast("Data terbaru berhasil dimuat dari Supabase Cloud.");
      renderCurrentPage();
      return true;
    }
    cloudSyncStatus = "local";
    cloudSyncNote = "Guru/akun ini belum menyimpan perangkat ajar ke cloud.";
    if (showFeedback) showToast(cloudSyncNote);
    renderWorkspaceBar();
    return false;
  }

  async function populateRegMgmpDropdown() {
    const sel = document.getElementById("regMgmp");
    if (!sel) return;
    const defaultName = "MGMP PAK SMP Kab. Kapuas";
    let units = [{ id: "mgmp-kapuas", nama: defaultName }];
    if (isSupaActive() && typeof window.SIAP_SUPA.listPublicMgmpUnits === "function") {
      units = await window.SIAP_SUPA.listPublicMgmpUnits();
    } else if (window.SIAP_AUTH && typeof window.SIAP_AUTH.listMgmpUnits === "function") {
      units = window.SIAP_AUTH.listMgmpUnits();
    }
    const prev = sel.value;
    const seen = new Set();
    const opts = [];
    units.forEach(u => {
      const n = String(u.nama || "").trim();
      if (!n || u.id === "all" || seen.has(n.toLowerCase())) return;
      seen.add(n.toLowerCase());
      opts.push(`<option value="${esc(n)}">${esc(n)}</option>`);
    });
    if (!seen.has(defaultName.toLowerCase())) {
      opts.unshift(`<option value="${esc(defaultName)}">${esc(defaultName)}</option>`);
    }
    opts.push(`<option value="__other__">+ Wilayah MGMP Lainnya...</option>`);
    sel.innerHTML = opts.join("");
    if (prev && Array.from(sel.options).some(o => o.value === prev)) {
      sel.value = prev;
    }
  }

  function loadMasterTemplate() {
    try {
      const raw = localStorage.getItem(MASTER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.tpList && parsed.elemen && parsed.identity) {
          return ensureStateShape(parsed);
        }
      }
      // Migrate legacy single-tenant data into Master Bank once
      for (const lk of LEGACY_KEYS) {
        const lRaw = localStorage.getItem(lk);
        if (lRaw) {
          const parsed = JSON.parse(lRaw);
          if (parsed && parsed.tpList && parsed.elemen && parsed.identity) {
            const shaped = ensureStateShape(parsed);
            shaped.meta = { source: "master", clonedAt: null, updatedAt: new Date().toISOString().slice(0, 10) };
            localStorage.setItem(MASTER_KEY, JSON.stringify(shaped));
            return shaped;
          }
        }
      }
    } catch (e) {
      console.warn("Gagal memuat Master Template:", e);
    }
    const def = window.SIPAK_DATA.buildDefaultState();
    try { localStorage.setItem(MASTER_KEY, JSON.stringify(def)); } catch (e) {}
    return def;
  }

  function hasUserWorkspace(userId) {
    return !!localStorage.getItem(WS_PREFIX + userId);
  }

  function loadUserWorkspace(userId) {
    try {
      const raw = localStorage.getItem(WS_PREFIX + userId);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.tpList && parsed.elemen && parsed.identity) {
          return ensureStateShape(parsed);
        }
      }
    } catch (e) {}
    return null;
  }

  function cloneMasterToWorkspace(user, preserveProfile = false) {
    const master = loadMasterTemplate();
    const cloned = JSON.parse(JSON.stringify(master));
    const existing = preserveProfile ? loadUserWorkspace(user.id || user.userId) : null;
    if (existing && existing.identity) {
      cloned.identity = { ...existing.identity };
      cloned.layout = existing.layout ? { ...existing.layout } : { ...window.SIPAK_DATA.DEFAULT_LAYOUT };
    } else {
      cloned.identity.namaGuru = user.nama || cloned.identity.namaGuru;
      cloned.identity.sekolah = user.sekolah || cloned.identity.sekolah;
    }
    cloned.meta = {
      source: "cloned-master",
      ownerId: user.id || user.userId,
      ownerName: user.nama || "",
      clonedAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10)
    };
    const key = WS_PREFIX + (user.id || user.userId);
    localStorage.setItem(key, JSON.stringify(cloned));
    return cloned;
  }

  function createBlankWorkspace(user) {
    const master = loadMasterTemplate();
    const blank = {
      version: 2,
      meta: {
        source: "blank",
        ownerId: user.id || user.userId,
        ownerName: user.nama || "",
        clonedAt: null,
        updatedAt: new Date().toISOString().slice(0, 10)
      },
      layout: { ...window.SIPAK_DATA.DEFAULT_LAYOUT },
      identity: {
        ...window.SIPAK_DATA.DEFAULT_IDENTITY,
        sekolah: user.sekolah || "Nama SMP Anda",
        namaGuru: user.nama || "Nama Guru PAK",
        logoAplikasi: "",
        logoDinas: "",
        logoSekolah: ""
      },
      cpUmum: JSON.parse(JSON.stringify(master.cpUmum)),
      elemen: JSON.parse(JSON.stringify(master.elemen)),
      tpList: [],
      kktp: {},
      modulAjar: {},
      prosemWeeks: {},
      prosemSchedule: {}
    };
    [7, 8, 9].forEach(g => [1, 2].forEach(s => {
      blank.prosemWeeks[`${g}-${s}`] = window.SIPAK_DATA.createDefaultWeekStatus(g, s);
      blank.prosemSchedule[`${g}-${s}`] = {};
    }));
    localStorage.setItem(WS_PREFIX + (user.id || user.userId), JSON.stringify(blank));
    return blank;
  }

  function loadWorkspaceById(wsId) {
    if (wsId === "master") return loadMasterTemplate();
    return loadUserWorkspace(wsId) || loadMasterTemplate();
  }

  function saveState(toastMsg) {
    if (isPengawas()) return;
    if (activeWorkspaceId !== getOwnWorkspaceId()) return;
    if (!state.meta) state.meta = {};
    state.meta.updatedAt = new Date().toISOString().slice(0, 10);
    const key = (isAdmin() && activeWorkspaceId === "master")
      ? MASTER_KEY
      : (WS_PREFIX + (currentSession ? currentSession.userId : "default"));
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch (e) {
      console.warn("Gagal menyimpan workspace:", e);
    }
    if (window.SIAP_EXPORT) window.SIAP_EXPORT.applyPrintLayoutCss(state);
    updateSidebarSummary();
    if (toastMsg) showToast(toastMsg);
    if (isSupaActive() && !isPengawas() && activeWorkspaceId === getOwnWorkspaceId()) {
      scheduleCloudSave();
    }
  }

  function renderCloudStatusPill() {
    if (!isSupaActive()) {
      return `<span class="cloud-sync-pill is-local" title="Data tersimpan di browser perangkat ini">Lokal</span>`;
    }
    if (cloudSyncStatus === "saving") {
      return `<span class="cloud-sync-pill is-saving" title="Menyinkronkan ke database Supabase">↻ Menyimpan...</span>`;
    }
    if (cloudSyncStatus === "synced") {
      return `<span class="cloud-sync-pill is-synced" title="${esc(cloudSyncNote || "Tersinkron ke Supabase Cloud")}">☁ Tersinkron</span>`;
    }
    if (cloudSyncStatus === "needs-sql") {
      return `<span class="cloud-sync-pill is-warn" title="${esc(cloudSyncNote || "Jalankan supabase-workspace-sync.sql di Supabase SQL Editor")}">⚠ Perlu SQL Sync</span>`;
    }
    if (cloudSyncStatus === "error") {
      return `<span class="cloud-sync-pill is-warn" title="${esc(cloudSyncNote || "Gagal sinkronisasi ke cloud")}">⚠ Belum Tersinkron</span>`;
    }
    return `<span class="cloud-sync-pill is-local" title="${esc(cloudSyncNote || "Belum disimpan ke cloud")}">☁ Cloud Siap</span>`;
  }

  function scheduleCloudSave() {
    if (!isSupaActive() || isPengawas() || activeWorkspaceId !== getOwnWorkspaceId()) return;
    if (!cloudSchemaReady) return;
    cloudSyncStatus = "saving";
    if (cloudSaveTimer) clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(() => {
      syncActiveWorkspaceToCloud(false);
    }, 1500);
    const bar = document.getElementById("workspaceBar");
    if (bar && bar.style.display !== "none") {
      const oldPill = bar.querySelector(".cloud-sync-pill");
      if (oldPill) oldPill.outerHTML = renderCloudStatusPill();
    }
  }

  async function syncActiveWorkspaceToCloud(showFeedback) {
    if (!isSupaActive() || isPengawas() || activeWorkspaceId !== getOwnWorkspaceId()) return;
    const isMaster = isAdmin() && activeWorkspaceId === "master";
    cloudSyncStatus = "saving";
    const bar = document.getElementById("workspaceBar");
    if (bar) {
      const oldPill = bar.querySelector(".cloud-sync-pill");
      if (oldPill) oldPill.outerHTML = renderCloudStatusPill();
    }
    const res = await window.SIAP_SUPA.saveCloudWorkspace(isMaster, state);
    if (res.ok) {
      cloudSchemaReady = true;
      cloudSyncStatus = "synced";
      cloudSyncNote = "Tersimpan di Supabase Cloud (" + new Date(res.updatedAt || Date.now()).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + ")";
      if (showFeedback) showToast("Perangkat ajar berhasil disimpan ke Supabase Cloud.");
    } else if (res.schemaReady === false) {
      cloudSchemaReady = false;
      cloudSyncStatus = "needs-sql";
      cloudSyncNote = res.message || "Jalankan supabase-workspace-sync.sql di Supabase SQL Editor.";
      if (showFeedback) showToast(cloudSyncNote);
    } else {
      cloudSyncStatus = "error";
      cloudSyncNote = res.message || "Gagal menyimpan ke Supabase Cloud.";
      if (showFeedback) showToast(cloudSyncNote);
    }
    renderWorkspaceBar();
  }

  async function pullWorkspaceFromCloud(wsId, showFeedback) {
    if (!isSupaActive()) return false;
    const res = await window.SIAP_SUPA.fetchCloudWorkspace(wsId);
    if (!res.ok) {
      if (res.schemaReady === false) {
        cloudSchemaReady = false;
        cloudSyncStatus = "needs-sql";
        cloudSyncNote = res.message;
      } else {
        cloudSyncStatus = "error";
        cloudSyncNote = res.message || "Gagal memuat dari cloud.";
      }
      if (showFeedback) showToast(cloudSyncNote);
      renderWorkspaceBar();
      return false;
    }
    cloudSchemaReady = true;
    if (res.data && res.data.tpList && res.data.elemen && res.data.identity) {
      state = ensureStateShape(res.data);
      // Simpan salinan lokal untuk pemilik (bukan Pengawas — agar tidak ada cache data guru di browser Pengawas)
      if (!isPengawas() && activeWorkspaceId === getOwnWorkspaceId()) {
        const key = (isAdmin() && wsId === "master") ? MASTER_KEY : (WS_PREFIX + wsId);
        try { localStorage.setItem(key, JSON.stringify(state)); } catch (e) {}
      }
      cloudSyncStatus = "synced";
      cloudSyncNote = "Dimuat dari Supabase Cloud" + (res.updatedAt ? ` (${new Date(res.updatedAt).toLocaleDateString("id-ID")})` : "");
      if (window.SIAP_EXPORT) window.SIAP_EXPORT.applyPrintLayoutCss(state);
      if (showFeedback) showToast("Data terbaru berhasil dimuat dari Supabase Cloud.");
      renderCurrentPage();
      return true;
    }
    cloudSyncStatus = "local";
    cloudSyncNote = "Guru/akun ini belum menyimpan perangkat ajar ke cloud.";
    if (showFeedback) showToast(cloudSyncNote);
    renderWorkspaceBar();
    return false;
  }

  async function populateRegMgmpDropdown() {
    const sel = document.getElementById("regMgmp");
    if (!sel) return;
    const defaultName = "MGMP PAK SMP Kab. Kapuas";
    let units = [{ id: "mgmp-kapuas", nama: defaultName }];
    if (isSupaActive() && typeof window.SIAP_SUPA.listPublicMgmpUnits === "function") {
      units = await window.SIAP_SUPA.listPublicMgmpUnits();
    } else if (window.SIAP_AUTH && typeof window.SIAP_AUTH.listMgmpUnits === "function") {
      units = window.SIAP_AUTH.listMgmpUnits();
    }
    const prev = sel.value;
    const seen = new Set();
    const opts = [];
    units.forEach(u => {
      const n = String(u.nama || "").trim();
      if (!n || u.id === "all" || seen.has(n.toLowerCase())) return;
      seen.add(n.toLowerCase());
      opts.push(`<option value="${esc(n)}">${esc(n)}</option>`);
    });
    if (!seen.has(defaultName.toLowerCase())) {
      opts.unshift(`<option value="${esc(defaultName)}">${esc(defaultName)}</option>`);
    }
    opts.push(`<option value="__other__">+ Wilayah MGMP Lainnya...</option>`);
    sel.innerHTML = opts.join("");
    if (prev && Array.from(sel.options).some(o => o.value === prev)) {
      sel.value = prev;
    }
  }

  // ==================== HELPERS ====================
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getElemenById(id) {
    return state.elemen.find(e => e.id === id) || state.elemen[0];
  }

  function getGradeTps(grade, semester) {
    return state.tpList
      .filter(t => t.grade === grade && (semester == null || t.semester === semester))
      .sort((a, b) => a.semester - b.semester || a.order - b.order);
  }

  function sumJp(list) {
    return list.reduce((acc, t) => acc + (Number(t.jp) || 0), 0);
  }

  function getProsemKey(grade, sem) {
    return `${grade}-${sem}`;
  }

  function ensureProsemStructures(grade, sem) {
    const key = getProsemKey(grade, sem);
    if (!state.prosemWeeks[key]) {
      state.prosemWeeks[key] = window.SIPAK_DATA.createDefaultWeekStatus(grade, sem);
    }
    if (!state.prosemSchedule[key]) {
      state.prosemSchedule[key] = {};
    }
    return {
      weeks: state.prosemWeeks[key],
      schedule: state.prosemSchedule[key]
    };
  }

  function ensureKktp(tp) {
    if (!state.kktp[tp.id]) {
      state.kktp[tp.id] = window.SIPAK_DATA.buildDefaultKktpForTp(tp);
    }
    return state.kktp[tp.id];
  }

  function ensureModul(tp) {
    if (!state.modulAjar) state.modulAjar = {};
    if (!state.modulAjar[tp.id] && window.SIAP_MODUL) {
      state.modulAjar[tp.id] = window.SIAP_MODUL.buildDefaultModulForTp(tp, state);
    }
    const m = state.modulAjar[tp.id];
    if (m) {
      if (!Array.isArray(m.videos)) m.videos = [];
      if (!Array.isArray(m.pptSlides)) m.pptSlides = [];
      if (m.pptTitle === undefined) m.pptTitle = `Materi Ajar — ${String(tp.bab || "").replace(/^Bab\s+\d+:\s*/i, "")}`;
      if (m.pptLink === undefined) m.pptLink = "";
      if (m.pptNotes === undefined) m.pptNotes = "";
    }
    return m;
  }

  function isSafeHttpUrl(url) {
    if (window.SIAP_MODUL && typeof window.SIAP_MODUL.isSafeHttpUrl === "function") {
      return window.SIAP_MODUL.isSafeHttpUrl(url);
    }
    return /^https?:\/\/[^\s<>"']+$/i.test(String(url || "").trim());
  }

  function getYouTubeEmbedId(url) {
    if (window.SIAP_MODUL && typeof window.SIAP_MODUL.getYouTubeId === "function") {
      return window.SIAP_MODUL.getYouTubeId(url);
    }
    return "";
  }

  function isSafeSlideImg(src) {
    const s = String(src || "").trim();
    return /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(s) || isSafeHttpUrl(s);
  }

  function countEffectiveWeeks(grade, sem) {
    const { weeks } = ensureProsemStructures(grade, sem);
    const months = window.SIPAK_DATA.PROSEM_MONTHS[sem];
    let count = 0;
    months.forEach(m => {
      for (let w = 1; w <= m.weeks; w++) {
        if ((weeks[`${m.key}-${w}`] || "efektif") === "efektif") count++;
      }
    });
    return count;
  }

  function getScheduledJpForTp(tp) {
    const { schedule } = ensureProsemStructures(tp.grade, tp.semester);
    const row = schedule[tp.id] || {};
    return Object.values(row).reduce((a, b) => a + (Number(b) || 0), 0);
  }

  function showToast(msg) {
    const container = document.getElementById("toastContainer");
    const el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F3D27D" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg><span>${esc(msg)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  function openModal(title, bodyHtml, footerHtml, wide = false) {
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalBody").innerHTML = bodyHtml;
    document.getElementById("modalFooter").innerHTML = footerHtml;
    const modalEl = document.querySelector("#modalBackdrop .modal");
    if (modalEl) modalEl.classList.toggle("modal-wide", !!wide);
    document.getElementById("modalBackdrop").classList.add("open");
  }

  function closeModal(force) {
    if (modalLocked && force !== true) return;
    modalLocked = false;
    document.getElementById("modalBackdrop").classList.remove("open");
    const modalEl = document.querySelector("#modalBackdrop .modal");
    if (modalEl) modalEl.classList.remove("modal-wide");
    const closeBtn = document.getElementById("modalCloseBtn");
    if (closeBtn) closeBtn.style.visibility = "";
  }

  function uploadBtnHtml(target) {
    return `
      <button class="btn btn-sm btn-upload no-print" data-upload-doc="${target}" title="Baca otomatis file Word (.docx/.doc) atau PDF (.pdf)">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
        <span>Upload Word / PDF</span>
      </button>
    `;
  }

  const DEFAULT_BRAND_SVG = `
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 3v9"/>
      <path d="M9 6h6"/>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H12v4H6.5a2.5 2.5 0 0 1-2.5-1.5z"/>
      <path d="M20 19.5A2.5 2.5 0 0 0 17.5 17H12v4h5.5a2.5 2.5 0 0 0 2.5-1.5z"/>
      <path d="M4 19.5V13a2 2 0 0 1 2-2h6"/>
      <path d="M20 19.5V13a2 2 0 0 0-2-2h-6"/>
    </svg>
  `;

  function getInitials(name) {
    const parts = String(name || "U").trim().replace(/,.*$/, "").split(/\s+/).filter(Boolean);
    if (!parts.length) return "U";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function isSafeImgSrc(src) {
    const s = String(src || "").trim();
    return /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(s) || /^https?:\/\//i.test(s);
  }

  function syncBrandLogos() {
    const logo = appConfig && appConfig.logoAplikasi;
    const validLogo = logo && isSafeImgSrc(logo) ? logo : "";
    ["sbBrandMark", "loginBrandMark"].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      if (validLogo) {
        el.classList.add("has-logo");
        el.innerHTML = `<img class="brand-logo-img" src="${esc(validLogo)}" alt="Logo Aplikasi">`;
      } else {
        el.classList.remove("has-logo");
        el.innerHTML = DEFAULT_BRAND_SVG;
      }
    });
  }

  function renderAvatarInner(foto, nama) {
    if (foto && isSafeImgSrc(foto)) {
      return `<img src="${esc(foto)}" alt="${esc(nama || "Foto pengguna")}">`;
    }
    return esc(getInitials(nama));
  }

  function resizeImageFile(file, maxSize, squareCrop, callback, onError) {
    if (!file) return;
    if (file.type === "image/svg+xml" && !squareCrop) {
      if (file.size > 120 * 1024) {
        onError("Ukuran file SVG maksimal 120 KB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => callback(String(reader.result));
      reader.onerror = () => onError("Gagal membaca file gambar.");
      reader.readAsDataURL(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w, h, sx = 0, sy = 0, sw = img.width, sh = img.height;
        if (squareCrop) {
          const minSide = Math.min(img.width, img.height);
          sx = (img.width - minSide) / 2;
          sy = (img.height - minSide) / 2;
          sw = minSide;
          sh = minSide;
          w = maxSize;
          h = maxSize;
        } else {
          const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
          w = Math.max(1, Math.round(img.width * ratio));
          h = Math.max(1, Math.round(img.height * ratio));
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
        const out = squareCrop
          ? canvas.toDataURL("image/jpeg", 0.85)
          : canvas.toDataURL("image/png");
        callback(out);
      };
      img.onerror = () => onError("File gambar tidak valid atau rusak.");
      img.src = reader.result;
    };
    reader.onerror = () => onError("Gagal membaca file gambar.");
    reader.readAsDataURL(file);
  }

  function renderPengawasWatermark() {
    const wm = document.getElementById("pengawasWatermark");
    if (!wm) return;
    if (!isPengawas() || !currentSession) {
      wm.innerHTML = "";
      return;
    }
    const today = new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
    const text = `PENGAWAS • ${currentSession.username.toUpperCase()} • ${currentSession.nama} • HANYA BACA • ${today}`;
    wm.innerHTML = Array.from({ length: 28 }, () => `<div class="pengawas-wm-item">${esc(text)}</div>`).join("");
  }

  function applyRoleUiState() {
    const admin = isAdmin();
    const mgmp = isMgmp();
    const pengawas = isPengawas();
    const allowBackup = canAccessBackup();
    const allowUsers = canManageUsers();
    document.body.classList.toggle("pengawas-mode", pengawas);
    if (!pengawas) document.body.classList.remove("pengawas-blurred");
    renderPengawasWatermark();

    // Topbar export menu & Backup JSON visibility
    const expWrap = document.getElementById("topbarExportWrap");
    const pengawasBadge = document.getElementById("pengawasTopbarBadge");
    const expJsonBtn = document.getElementById("btnExportJson");
    const expJsonDiv = document.getElementById("exportJsonDivider");
    if (expWrap) expWrap.style.display = pengawas ? "none" : "block";
    if (pengawasBadge) pengawasBadge.style.display = pengawas ? "inline-flex" : "none";
    if (expJsonBtn) expJsonBtn.style.display = allowBackup ? "flex" : "none";
    if (expJsonDiv) expJsonDiv.style.display = allowBackup ? "block" : "none";

    // Sidebar menu visibility by role
    const navUsers = document.getElementById("navUsersItem");
    const navUsersBadge = document.getElementById("navUsersBadge");
    const navIdentitas = document.getElementById("navIdentitasItem");
    const navIdentitasLabel = document.getElementById("navIdentitasLabel");
    const navSettingsLabel = document.getElementById("navSettingsLabel");
    if (navUsers) navUsers.style.display = allowUsers ? "flex" : "none";
    if (navUsersBadge) {
      navUsersBadge.textContent = admin ? "Admin" : "MGMP";
      navUsersBadge.style.background = admin ? "rgba(212,164,55,0.3)" : "rgba(164,108,168,0.45)";
      navUsersBadge.style.color = admin ? "#FFF3C4" : "#F7E8F8";
    }
    if (navIdentitas) navIdentitas.style.display = pengawas ? "none" : "flex";
    if (navSettingsLabel) navSettingsLabel.style.display = pengawas ? "none" : "block";
    if (navIdentitasLabel) {
      navIdentitasLabel.textContent = admin ? "Identitas & Backup" : mgmp ? "Identitas MGMP & Backup" : "Identitas Sekolah";
    }
  }

  function buildUnitAndGuruSelectors(gurusInScope, extraSelfOptionHtml) {
    const units = [...new Set(gurusInScope.map(g => (g.sekolah || "").trim()).filter(Boolean))].sort();
    if (activeUnitFilter !== "all" && !units.includes(activeUnitFilter)) {
      activeUnitFilter = "all";
    }
    const filteredGurus = activeUnitFilter === "all"
      ? gurusInScope
      : gurusInScope.filter(g => (g.sekolah || "").trim() === activeUnitFilter);

    const unitOpts = units.map(u => `<option value="${esc(u)}" ${activeUnitFilter === u ? "selected" : ""}>${esc(u)}</option>`).join("");
    const guruOpts = filteredGurus.map(g => {
      const hasCloud = isSupaActive() && window.SIAP_SUPA.hasCloudWorkspace(g.id);
      const existsLocal = !isSupaActive() && hasUserWorkspace(g.id);
      const statusTag = hasCloud ? "Cloud" : existsLocal ? "Aktif" : "Default";
      const unitLabel = g.sekolah ? ` — ${g.sekolah}` : "";
      return `<option value="${esc(g.id)}" ${activeWorkspaceId === g.id ? "selected" : ""}>${esc(g.nama)}${esc(unitLabel)} (${statusTag})</option>`;
    }).join("");

    return `
      <select class="workspace-select" id="wsUnitFilterSelect" aria-label="Filter Unit Tugas">
        <option value="all" ${activeUnitFilter === "all" ? "selected" : ""}>Semua Unit Tugas (${units.length})</option>
        ${unitOpts}
      </select>
      <select class="workspace-select" id="wsSwitcherSelect" aria-label="Pilih Nama Guru">
        ${extraSelfOptionHtml}
        ${guruOpts || `<option disabled>(Belum ada guru pada unit ini)</option>`}
      </select>
    `;
  }

  function renderWorkspaceBar() {
    const bar = document.getElementById("workspaceBar");
    if (!bar || !currentSession) return;
    bar.style.display = "flex";
    bar.classList.remove("is-master", "is-mgmp", "is-pengawas");

    const gurusInScope = getVisibleGurusInScope();

    if (isAdmin()) {
      const isMaster = activeWorkspaceId === "master";
      bar.classList.toggle("is-master", isMaster);
      bar.innerHTML = `
        <div class="workspace-bar-left">
          <span class="workspace-pill">${isMaster ? "Master Template" : "Tinjau Guru (Baca)"}</span>
          <span>${isMaster
            ? "Perubahan di sini hanya memperbarui <strong>Master Bank</strong> dan <strong>tidak menimpa</strong> draf guru."
            : "Meninjau ruang kerja guru (<strong>Baca Saja</strong>). Pilih Master Template untuk mengedit bank baku."
          }</span>
        </div>
        <div class="workspace-bar-right">
          ${renderCloudStatusPill()}
          ${isMaster ? `<button type="button" class="btn btn-sm" id="btnSaveCloudBar" title="Simpan Master Template ke Supabase Cloud">☁ Simpan</button>` : `<button type="button" class="btn btn-sm" id="btnRefreshCloudBar" title="Muat ulang data terbaru guru dari cloud">↻ Muat Cloud</button>`}
          ${buildUnitAndGuruSelectors(gurusInScope, `<option value="master" ${isMaster ? "selected" : ""}>Master Template (Bank Baku)</option>`)}
        </div>
      `;
    } else if (isMgmp()) {
      const isOwn = activeWorkspaceId === currentSession.userId;
      bar.classList.add("is-mgmp");
      bar.innerHTML = `
        <div class="workspace-bar-left">
          <span class="workspace-pill">${isOwn ? "Ketua MGMP" : "Tinjau Guru (Baca)"}</span>
          <span>${isOwn
            ? `<strong>${esc(currentSession.mgmpNama || "MGMP PAK SMP")}</strong> • Admin Lokal (${gurusInScope.length} guru binaan).`
            : `Meninjau perangkat ajar guru binaan (<strong>Baca Saja</strong>). Kembali ke Ruang Kerja MGMP untuk mengedit.`
          }</span>
        </div>
        <div class="workspace-bar-right">
          ${renderCloudStatusPill()}
          ${isOwn
            ? `<button type="button" class="btn btn-sm" id="btnSaveCloudBar" title="Simpan ke Supabase Cloud">☁ Simpan</button><button type="button" class="btn btn-sm" id="btnCloneFromMasterBar">↻ Salin Master</button>`
            : `<button type="button" class="btn btn-sm" id="btnRefreshCloudBar" title="Muat ulang data terbaru guru dari cloud">↻ Muat Cloud</button>`}
          ${buildUnitAndGuruSelectors(gurusInScope, `<option value="${esc(currentSession.userId)}" ${isOwn ? "selected" : ""}>Ruang Kerja MGMP Saya</option>`)}
        </div>
      `;
    } else if (isPengawas()) {
      bar.classList.add("is-pengawas");
      const activeGuru = gurusInScope.find(g => g.id === activeWorkspaceId);
      const isGlobal = currentSession.mgmpId === "all";
      bar.innerHTML = `
        <div class="workspace-bar-left">
          <span class="workspace-pill">${isGlobal ? "Pengawas Global • Baca" : "Pengawas • Baca Saja"}</span>
          <span>${activeGuru
            ? `Membaca: <strong>${esc(activeGuru.nama)}</strong> (${esc(activeGuru.sekolah || "Tanpa unit")})`
            : `Menampilkan <strong>Master Template</strong> • Pilih Unit Tugas / Nama Guru di kanan.`
          }</span>
        </div>
        <div class="workspace-bar-right">
          ${renderCloudStatusPill()}
          ${isSupaActive() ? `<button type="button" class="btn btn-sm" id="btnRefreshCloudBar" title="Muat ulang data terbaru guru dari cloud">↻ Muat Cloud</button>` : ""}
          ${buildUnitAndGuruSelectors(gurusInScope, `<option value="master" ${activeWorkspaceId === "master" ? "selected" : ""}>Master Template (Standar Nasional)</option>`)}
        </div>
      `;
    } else {
      const clonedAt = state.meta && state.meta.clonedAt;
      bar.innerHTML = `
        <div class="workspace-bar-left">
          <span class="workspace-pill">Ruang Kerja Pribadi</span>
          <span><strong>${esc(currentSession.nama)}</strong> • ${esc(currentSession.mgmpNama || "MGMP PAK SMP")}${clonedAt ? ` • Disalin (${esc(clonedAt)})` : ""}.</span>
        </div>
        <div class="workspace-bar-right">
          ${renderCloudStatusPill()}
          ${isSupaActive() ? `<button type="button" class="btn btn-sm" id="btnSaveCloudBar" title="Simpan perangkat ajar ke Supabase Cloud">☁ Simpan</button>` : ""}
          <button type="button" class="btn btn-sm" id="btnCloneFromMasterBar">↻ Salin dari Master Template</button>
        </div>
      `;
    }

    const unitSel = document.getElementById("wsUnitFilterSelect");
    if (unitSel) {
      unitSel.onchange = async () => {
        activeUnitFilter = unitSel.value;
        const nextGurus = activeUnitFilter === "all"
          ? gurusInScope
          : gurusInScope.filter(g => (g.sekolah || "").trim() === activeUnitFilter);
        if (activeUnitFilter !== "all" && nextGurus.length > 0) {
          activeWorkspaceId = nextGurus[0].id;
          state = loadWorkspaceById(activeWorkspaceId);
          ui.modulTpId = null;
          if (isSupaActive()) await pullWorkspaceFromCloud(activeWorkspaceId, false);
        }
        renderCurrentPage();
      };
    }

    const sel = document.getElementById("wsSwitcherSelect");
    if (sel) {
      sel.onchange = async () => {
        activeWorkspaceId = sel.value;
        state = loadWorkspaceById(activeWorkspaceId);
        ui.modulTpId = null;
        if (window.SIAP_EXPORT) window.SIAP_EXPORT.applyPrintLayoutCss(state);
        renderCurrentPage();
        if (isSupaActive()) {
          await pullWorkspaceFromCloud(activeWorkspaceId, false);
        }
      };
    }

    const btnSaveCloud = document.getElementById("btnSaveCloudBar");
    if (btnSaveCloud) btnSaveCloud.onclick = () => syncActiveWorkspaceToCloud(true);

    const btnRefreshCloud = document.getElementById("btnRefreshCloudBar");
    if (btnRefreshCloud) {
      btnRefreshCloud.onclick = async () => {
        await window.SIAP_SUPA.refreshUsersCache();
        await window.SIAP_SUPA.refreshWorkspaceIndex();
        await pullWorkspaceFromCloud(activeWorkspaceId, true);
      };
    }

    const btnClone = document.getElementById("btnCloneFromMasterBar");
    if (btnClone) btnClone.onclick = () => openCloneMasterModal(false);
  }

  function openCloneMasterModal(isFirstLogin = false) {
    openModal(
      isFirstLogin ? "Selamat Datang! Siapkan Ruang Kerja Guru" : "Salin dari Master Template",
      `
        <div style="line-height:1.6;color:var(--ink-secondary);font-size:13.2px;">
          <p style="margin-top:0;">Setiap Guru PAK memiliki <strong>ruang kerja pribadi terisolasi</strong> (<code>user_id</code>). Perubahan Anda <strong>tidak mengganggu</strong> guru lain maupun Master Template.</p>
          <div class="callout callout-navy" style="margin:12px 0;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
            <div><strong>Master Template</strong> berisi perangkat ajar standar Kurikulum Merdeka Fase D (CP BSKAP 032/2024, 42 TP/ATP, KKTP, Modul Ajar Pembelajaran Mendalam, Prota, &amp; Prosem).</div>
          </div>
          ${!isFirstLogin ? `
            <label style="display:flex;align-items:center;gap:8px;padding:10px 12px;border:1px solid var(--border-strong);border-radius:8px;background:#FAF9F5;cursor:pointer;margin-top:10px;">
              <input type="checkbox" id="chkKeepSchoolProfile" checked>
              <span><strong>Pertahankan Profil Sekolah, Logo &amp; Layout Cetak</strong> saya saat menyalin ulang isi CP/TP/ATP/KKTP/Prota/Prosem dari Master.</span>
            </label>
          ` : ""}
        </div>
      `,
      isFirstLogin ? `
        <button class="btn" id="btnStartBlankWs">Mulai Ruang Kosong</button>
        <button class="btn btn-primary" id="btnConfirmCloneMaster">Salin dari Master Template</button>
      ` : `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="btnConfirmCloneMaster">Salin Ulang dari Master</button>
      `
    );

    const cancelBtn = document.getElementById("modalCancel");
    if (cancelBtn) cancelBtn.onclick = closeModal;

    const blankBtn = document.getElementById("btnStartBlankWs");
    if (blankBtn) {
      blankBtn.onclick = () => {
        state = createBlankWorkspace(currentSession);
        activeWorkspaceId = currentSession.userId;
        closeModal();
        showToast("Ruang kerja kosong berhasil dibuat.");
        navigate("identitas");
      };
    }

    document.getElementById("btnConfirmCloneMaster").onclick = () => {
      const keepEl = document.getElementById("chkKeepSchoolProfile");
      const keep = !isFirstLogin && keepEl ? keepEl.checked : false;
      state = cloneMasterToWorkspace(currentSession, keep);
      activeWorkspaceId = currentSession.userId;
      if (window.SIAP_EXPORT) window.SIAP_EXPORT.applyPrintLayoutCss(state);
      closeModal();
      showToast("Master Template berhasil disalin ke ruang kerja pribadi Anda!");
      renderCurrentPage();
    };
  }

  function updateSidebarSummary() {
    const id = state.identity;
    syncBrandLogos();
    applyRoleUiState();
    renderWorkspaceBar();
    if (window.SIAP_EXPORT) window.SIAP_EXPORT.applyPrintLayoutCss(state);
    const rolePill = document.getElementById("sbRolePill");
    if (rolePill) {
      const admin = isAdmin();
      const mgmp = isMgmp();
      const pengawas = isPengawas();
      rolePill.textContent = admin ? "MASTER ADMIN" : mgmp ? "KETUA MGMP" : pengawas ? "PENGAWAS • BACA" : "USER • GURU";
      rolePill.classList.toggle("is-admin", admin);
      rolePill.classList.toggle("is-mgmp", mgmp);
      rolePill.classList.toggle("is-pengawas", pengawas);
    }
    const displayName = (currentSession && currentSession.nama) || id.namaGuru || "Guru PAK-BP";
    const displaySchool = (currentSession && currentSession.sekolah) || id.sekolah || "Sekolah";
    const avatarEl = document.getElementById("sbUserAvatar");
    if (avatarEl) {
      avatarEl.innerHTML = renderAvatarInner(currentSession && currentSession.foto, displayName);
    }
    document.getElementById("sbTeacherName").textContent = displayName;
    document.getElementById("sbSchoolName").textContent = displaySchool;
    document.getElementById("sbYear").textContent = `TA ${id.tahunAjaran || "-"}`;
    const badge = document.getElementById("navTpCount");
    if (badge) badge.textContent = getGradeTps(ui.grade).length;
  }

  // ==================== PRINT KOP SURAT & SIGNATURE ====================
  function renderKopInnerHtml() {
    const id = state.identity;
    const cfg = window.SIAP_EXPORT ? window.SIAP_EXPORT.getLayoutConfig(state) : { kopLogoMode: "dinas-sekolah" };
    const showDinas = cfg.kopLogoMode === "dinas-sekolah" && id.logoDinas && isSafeImgSrc(id.logoDinas);
    const showSekolah = (cfg.kopLogoMode === "dinas-sekolah" || cfg.kopLogoMode === "sekolah") && id.logoSekolah && isSafeImgSrc(id.logoSekolah);
    return `
      <div class="${(showDinas || showSekolah) ? "kop-dual-logo" : ""}">
        ${showDinas ? `<img class="kop-logo-img" src="${esc(id.logoDinas)}" alt="Logo Dinas">` : (showSekolah ? `<div style="width:56px;flex-shrink:0;"></div>` : "")}
        <div class="kop-text">
          <div class="kop-instansi">${esc(id.instansi)}</div>
          <div class="kop-instansi">${esc(id.dinas)}</div>
          <div class="kop-sekolah">${esc(id.sekolah)}</div>
          <div class="kop-alamat">${esc(id.alamat)} ${id.npsn ? "• NPSN: " + esc(id.npsn) : ""}</div>
        </div>
        ${showSekolah ? `<img class="kop-logo-img" src="${esc(id.logoSekolah)}" alt="Logo Sekolah">` : (showDinas ? `<div style="width:56px;flex-shrink:0;"></div>` : "")}
      </div>
    `;
  }

  function renderPrintHeader(docTitle, subtitle) {
    const id = state.identity;
    return `
      <div class="print-only kop-surat">
        ${renderKopInnerHtml()}
      </div>
      <div class="print-only doc-title-print">
        <h2>${esc(docTitle)}</h2>
        <p>${esc(subtitle || id.mapel)}</p>
      </div>
      <div class="print-only doc-meta-print">
        <div><span>Satuan Pendidikan</span>: ${esc(id.sekolah)}</div>
        <div><span>Tahun Ajaran</span>: ${esc(id.tahunAjaran)}</div>
        <div><span>Mata Pelajaran</span>: ${esc(id.mapel)}</div>
        <div><span>Kelas / Fase</span>: Kelas ${GRADE_ROMAN[ui.grade]} (${ui.grade}) / Fase D</div>
        <div><span>Guru Pengampu</span>: ${esc(id.namaGuru)}</div>
        <div><span>Alokasi Waktu</span>: ${esc(id.alokasiMinggu)} JP / Minggu (+${esc(id.p5Minggu)} JP P5)</div>
      </div>
    `;
  }

  function renderPrintSignature() {
    const id = state.identity;
    return `
      <div class="print-only ttd-block">
        <div class="ttd-col">
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div class="ttd-space"></div>
          <div class="ttd-name">${esc(id.kepalaSekolah)}</div>
          <div>NIP. ${esc(id.nipKepsek || "-")}</div>
        </div>
        <div class="ttd-col">
          <div>${esc(id.kota)}, ${esc(id.tanggalTtd)}</div>
          <div>Guru Mata Pelajaran</div>
          <div class="ttd-space"></div>
          <div class="ttd-name">${esc(id.namaGuru)}</div>
          <div>NIP. ${esc(id.nipGuru || "-")}</div>
        </div>
      </div>
    `;
  }

  // ==================== NAVIGATION & HEADER ====================
  function navigate(page) {
    // Fail-closed: block unauthenticated access to protected routes
    if (!currentSession) {
      if (ROUTE_PERMISSIONS[page]) pendingRoute = page;
      showLoginScreen("login");
      showToast("Silakan login terlebih dahulu untuk mengakses halaman ini.");
      return;
    }
    if (modalLocked) {
      showToast("Selesaikan pembaruan kata sandi terlebih dahulu sebelum berpindah halaman.");
      syncHashRoute(ui.page);
      return;
    }
    const target = ROUTE_PERMISSIONS[page] ? page : "dashboard";
    if (!canAccessRoute(target)) {
      if (target === "users") {
        showToast("Halaman Kelola Pengguna hanya untuk Master Admin & Ketua MGMP PAK SMP.");
      } else if (target === "identitas") {
        showToast("Akun Pengawas hanya memiliki akses membaca perangkat ajar.");
      } else {
        showToast("Akses ditolak untuk peran akun Anda.");
      }
      if (ui.page !== "dashboard") {
        ui.page = "dashboard";
        syncHashRoute("dashboard");
        renderCurrentPage();
      } else {
        syncHashRoute("dashboard");
      }
      return;
    }
    ui.page = target;
    syncHashRoute(target);
    if (isPengawas() && ui.page === "modul") {
      ui.modulTab = "preview";
    }
    document.querySelectorAll("#sidebarNav .nav-item").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.page === target);
    });
    const meta = PAGE_META[target] || PAGE_META.dashboard;
    document.getElementById("pageHeading").textContent =
      (target === "users" && isMgmp()) ? "Kelola Guru & Pengawas MGMP" : meta.title;
    document.getElementById("pageCrumb").textContent =
      (target === "identitas" && !canAccessBackup())
        ? "Kop Surat, Logo Dinas/Sekolah, Foto Pengguna & Layout Cetak"
        : (target === "users" && isMgmp())
          ? `Admin Lokal • ${currentSession.mgmpNama || "MGMP PAK SMP"}`
          : meta.crumb;
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarOverlay").classList.remove("open");
    renderCurrentPage();
  }

  function renderCurrentPage() {
    updateSidebarSummary();
    const container = document.getElementById("appContent");
    switch (ui.page) {
      case "dashboard": container.innerHTML = viewDashboard(); break;
      case "cp":        container.innerHTML = viewCP(); break;
      case "tp":        container.innerHTML = viewTP(); break;
      case "atp":       container.innerHTML = viewATP(); break;
      case "kktp":      container.innerHTML = viewKKTP(); break;
      case "modul":     container.innerHTML = viewModulAjar(); break;
      case "prota":     container.innerHTML = viewProta(); break;
      case "prosem":    container.innerHTML = viewProsem(); break;
      case "users":     container.innerHTML = canManageUsers() ? viewUsers() : viewDashboard(); break;
      case "identitas": container.innerHTML = isPengawas() ? viewDashboard() : viewIdentitas(); break;
      default:          container.innerHTML = viewDashboard();
    }
    bindPageEvents();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // ==================== VIEW 1: DASHBOARD ====================
  function viewDashboard() {
    const id = state.identity;
    const allTps = state.tpList;
    const gradeTps = getGradeTps(ui.grade);
    const gradeJp = sumJp(gradeTps);
    const s1Tps = gradeTps.filter(t => t.semester === 1);
    const s2Tps = gradeTps.filter(t => t.semester === 2);

    const s1Sched = s1Tps.reduce((sum, tp) => sum + getScheduledJpForTp(tp), 0);
    const s2Sched = s2Tps.reduce((sum, tp) => sum + getScheduledJpForTp(tp), 0);
    const totalSched = s1Sched + s2Sched;
    const pctProsem = gradeJp > 0 ? Math.min(100, Math.round((totalSched / gradeJp) * 100)) : 0;

    const totalSub = state.elemen.reduce((a, e) => a + e.subelemen.length, 0);

    // JP distribution per Elemen for active grade
    const elemenBars = state.elemen.map(el => {
      const jp = sumJp(gradeTps.filter(t => t.elemenId === el.id));
      const count = gradeTps.filter(t => t.elemenId === el.id).length;
      const pct = gradeJp > 0 ? Math.round((jp / gradeJp) * 100) : 0;
      return `
        <div class="bar-row">
          <div class="bar-meta">
            <span>${esc(el.nama)} <span style="color:var(--ink-muted);font-weight:500;">(${count} TP)</span></span>
            <span>${jp} JP (${pct}%)</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:${el.color};"></div>
          </div>
        </div>
      `;
    }).join("");

    // Grade comparison rows
    const gradeRows = [7, 8, 9].map(g => {
      const ts = getGradeTps(g);
      const t1 = ts.filter(t => t.semester === 1);
      const t2 = ts.filter(t => t.semester === 2);
      const w1 = countEffectiveWeeks(g, 1);
      const w2 = countEffectiveWeeks(g, 2);
      const isActive = g === ui.grade;
      return `
        <tr style="${isActive ? 'background:#F4F7FC;font-weight:600;' : ''}">
          <td>
            <span class="badge-code">Kelas ${GRADE_ROMAN[g]}</span>
            ${isActive ? '<span class="badge badge-gold" style="margin-left:6px;">Aktif</span>' : ''}
          </td>
          <td class="center">${t1.length} TP / ${sumJp(t1)} JP</td>
          <td class="center">${t2.length} TP / ${sumJp(t2)} JP</td>
          <td class="center">${w1 + w2} mg</td>
          <td class="center"><strong>${sumJp(ts)} JP</strong></td>
          <td class="center">
            <button class="btn btn-sm" data-switch-grade="${g}" data-goto="prota">Lihat Prota</button>
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="hero-banner">
        <div style="position:relative;z-index:1;">
          <div class="hero-eyebrow">Kurikulum Merdeka • Fase D (Kelas VII, VIII, IX)</div>
          <div class="hero-greet-row">
            <div class="hero-avatar">${renderAvatarInner(currentSession && currentSession.foto, (currentSession && currentSession.nama) || id.namaGuru)}</div>
            <h2 style="margin:0;">Selamat Datang, ${esc((currentSession && currentSession.nama) || id.namaGuru)}</h2>
          </div>
          <p>Kelola seluruh perangkat administrasi <strong>${esc(id.mapel)}</strong> di <strong>${esc(id.sekolah)}</strong> secara terintegrasi — mulai dari CP, TP, ATP, KKTP, Program Tahunan, hingga matriks Program Semester siap cetak PDF, Word, dan Excel.</p>
        </div>
        <div class="hero-verse">
          <blockquote>&ldquo;Apa pun juga yang kamu perbuat, perbuatlah dengan segenap hatimu seperti untuk Tuhan dan bukan untuk manusia.&rdquo;</blockquote>
          <cite>Kolose 3:23</cite>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Total TP Fase D</div>
            <div class="kpi-value">${allTps.length}</div>
            <div class="kpi-meta">Kelas VII–IX • ${sumJp(allTps)} JP total</div>
          </div>
          <div class="kpi-icon" style="background:var(--primary-soft);color:var(--primary);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
          </div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Alokasi Kelas ${GRADE_ROMAN[ui.grade]}</div>
            <div class="kpi-value">${gradeJp} <span style="font-size:15px;font-weight:500;">JP</span></div>
            <div class="kpi-meta">${gradeTps.length} TP • S1: ${sumJp(s1Tps)} JP • S2: ${sumJp(s2Tps)} JP</div>
          </div>
          <div class="kpi-icon" style="background:var(--gold-soft);color:var(--gold);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Elemen CP Fase D</div>
            <div class="kpi-value">${state.elemen.length}</div>
            <div class="kpi-meta">${totalSub} Subelemen • BSKAP 032/2024</div>
          </div>
          <div class="kpi-icon" style="background:#F5EDF6;color:#6C3B6E;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          </div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Prosem Kelas ${GRADE_ROMAN[ui.grade]}</div>
            <div class="kpi-value">${pctProsem}%</div>
            <div class="kpi-meta">${totalSched} / ${gradeJp} JP terjadwal</div>
          </div>
          <div class="kpi-icon" style="background:var(--sage-soft);color:var(--sage);">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          </div>
        </div>
      </div>

      <div class="grid-main-side mb-20">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Akses Cepat Perangkat Administrasi</h3>
              <div class="card-subtitle">Klik kartu untuk membuka dokumen Kelas ${GRADE_ROMAN[ui.grade]}</div>
            </div>
          </div>
          <div class="card-body">
            <div class="grid-3">
              <button class="module-card" data-goto="cp">
                <div class="module-card-top">
                  <span class="module-tag" style="background:var(--el-1-bg);color:var(--el-1);">CP</span>
                </div>
                <h4>Capaian Pembelajaran</h4>
                <p>Rasional, CP umum Fase D, 4 Elemen &amp; 10 Subelemen resmi BSKAP.</p>
              </button>
              <button class="module-card" data-goto="tp">
                <div class="module-card-top">
                  <span class="module-tag" style="background:var(--gold-soft);color:#8A610C;">TP</span>
                  <span style="font-size:11px;color:var(--ink-muted);">${gradeTps.length} item</span>
                </div>
                <h4>Tujuan Pembelajaran</h4>
                <p>Tambah, edit, hapus TP lengkap ayat Alkitab &amp; dimensi P5.</p>
              </button>
              <button class="module-card" data-goto="atp">
                <div class="module-card-top">
                  <span class="module-tag" style="background:var(--el-3-bg);color:var(--el-3);">ATP</span>
                </div>
                <h4>Alur Tujuan Belajar</h4>
                <p>Urutkan alur TP per semester, asesmen, dan akumulasi JP.</p>
              </button>
              <button class="module-card" data-goto="kktp">
                <div class="module-card-top">
                  <span class="module-tag" style="background:var(--sage-soft);color:var(--sage);">KKTP</span>
                </div>
                <h4>Kriteria Ketercapaian</h4>
                <p>Rubrik 4 level, deskripsi kriteria, dan interval nilai KKM.</p>
              </button>
              <button class="module-card" data-goto="prota">
                <div class="module-card-top">
                  <span class="module-tag" style="background:var(--el-1-bg);color:var(--el-1);">PROTA</span>
                  <span style="font-size:11px;color:var(--ink-muted);">${gradeJp} JP</span>
                </div>
                <h4>Program Tahunan</h4>
                <p>Rekap alokasi waktu Semester 1 &amp; 2 tersinkronisasi otomatis.</p>
              </button>
              <button class="module-card" data-goto="prosem">
                <div class="module-card-top">
                  <span class="module-tag" style="background:var(--amber-soft);color:var(--amber);">PROSEM</span>
                  <span style="font-size:11px;color:var(--ink-muted);">${pctProsem}%</span>
                </div>
                <h4>Program Semester</h4>
                <p>Matriks interaktif distribusi JP per bulan dan pekan efektif.</p>
              </button>
              <button class="module-card" data-goto="modul" style="grid-column: 1 / -1; background: linear-gradient(90deg, #F5FBF8 0%, #FFFFFF 100%); border-color:#B7DCCD;">
                <div class="module-card-top">
                  <span class="module-tag" style="background:var(--sage-soft);color:var(--sage);">MODUL AJAR • PEMBELAJARAN MENDALAM</span>
                  <span style="font-size:11px;color:var(--sage);font-weight:700;">${gradeTps.length} Modul Siap Pakai</span>
                </div>
                <h4>Perencanaan Pembelajaran Mendalam (Deep Learning)</h4>
                <p>Format terbaru Kemendikdasmen lengkap: 8 Dimensi Profil Lulusan, Praktik Pedagogis, Kemitraan, Digital, Prinsip Berkesadaran/Bermakna/Menggembirakan, Tahap Memahami–Mengaplikasi–Merefleksi, Asesmen &amp; Lampiran LKPD.</p>
              </button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Sebaran JP per Elemen</h3>
              <div class="card-subtitle">Kelas ${GRADE_ROMAN[ui.grade]} (Total ${gradeJp} JP)</div>
            </div>
          </div>
          <div class="card-body">
            ${elemenBars}
            <div class="callout callout-navy" style="margin-top:18px;margin-bottom:0;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
              <div>
                <strong>Struktur Waktu Intrakurikuler:</strong> Kelas VII &amp; VIII = 72 JP/tahun (36 minggu efektif × 2 JP). Kelas IX = 64 JP/tahun (32 minggu efektif × 2 JP), ditambah 1 JP/minggu untuk P5.
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Ringkasan Administrasi Kelas VII, VIII, dan IX</h3>
            <div class="card-subtitle">Semua data tersimpan otomatis di browser perangkat ini (localStorage)</div>
          </div>
          <button class="btn btn-sm btn-primary pengawas-hide" data-goto="identitas">Atur Identitas &amp; Kop Surat</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tingkat Kelas</th>
                <th class="center">Semester 1 (Ganjil)</th>
                <th class="center">Semester 2 (Genap)</th>
                <th class="center">Pekan Efektif</th>
                <th class="center">Total JP/Tahun</th>
                <th class="center">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              ${gradeRows}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // ==================== VIEW 2: CP ====================
  function viewCP() {
    const q = ui.cpSearch.trim().toLowerCase();
    const filterEl = ui.cpElemenFilter;

    const cards = state.elemen
      .filter(el => filterEl === "all" || el.id === filterEl)
      .map(el => {
        const subs = el.subelemen.filter(s => {
          if (!q) return true;
          return s.nama.toLowerCase().includes(q) || s.cp.toLowerCase().includes(q) || el.nama.toLowerCase().includes(q);
        });
        if (!subs.length) return "";
        return `
          <div class="cp-card">
            <div class="cp-card-head" style="background:${el.color}0D;">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="badge ${el.badgeClass}">${esc(el.kode)}</span>
                <h3>${esc(el.nama)}</h3>
              </div>
              <span style="font-size:12px;color:var(--ink-muted);font-weight:600;">${subs.length} Subelemen</span>
            </div>
            <div style="padding:12px 20px 0;font-size:12.8px;color:var(--ink-secondary);">
              ${esc(el.ringkasan)}
            </div>
            <div class="cp-sub-grid">
              ${subs.map(s => `
                <div class="cp-sub-box">
                  <h4>
                    <span>${esc(s.nama)}</span>
                    <button class="btn btn-sm btn-icon no-print pengawas-hide" title="Edit Subelemen CP" data-edit-sub="${esc(el.id)}|${esc(s.id)}">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                    </button>
                  </h4>
                  <p>${esc(s.cp)}</p>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      }).join("");

    return `
      ${renderPrintHeader("CAPAIAN PEMBELAJARAN (CP) FASE D", `${state.identity.mapel} • ${state.cpUmum.regulasi}`)}

      <div class="toolbar no-print">
        <div class="toolbar-group">
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" class="input" id="cpSearchInput" placeholder="Cari elemen atau rumusan CP..." value="${esc(ui.cpSearch)}">
          </div>
          <select class="select" id="cpElemenSelect">
            <option value="all">Semua Elemen</option>
            ${state.elemen.map(el => `<option value="${el.id}" ${filterEl === el.id ? "selected" : ""}>${esc(el.nama)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-group">
          ${uploadBtnHtml("cp")}
          <button class="btn btn-primary pengawas-hide" id="btnEditCpUmum">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            Edit CP Umum &amp; Rasional
          </button>
        </div>
      </div>

      <div class="card mb-20">
        <div class="card-header">
          <div>
            <h3 class="card-title">Capaian Pembelajaran Umum — Fase D (SMP Kelas VII, VIII, IX)</h3>
            <div class="card-subtitle">Rujukan: ${esc(state.cpUmum.regulasi)}</div>
          </div>
        </div>
        <div class="card-body">
          <div style="margin-bottom:12px;">
            <strong style="color:var(--primary-dark);font-size:12.5px;text-transform:uppercase;letter-spacing:0.4px;">Rasional Fase D</strong>
            <p style="margin:5px 0 0;color:var(--ink-secondary);line-height:1.6;">${esc(state.cpUmum.rasional)}</p>
          </div>
          <div style="padding:14px 16px;background:var(--primary-soft);border-left:4px solid var(--primary);border-radius:8px;">
            <strong style="color:var(--primary-dark);font-size:12.5px;text-transform:uppercase;letter-spacing:0.4px;">Deskripsi Akhir Fase D</strong>
            <p style="margin:5px 0 0;color:var(--ink);line-height:1.65;">${esc(state.cpUmum.teks)}</p>
          </div>
        </div>
      </div>

      ${cards || `<div class="card"><div class="card-body" style="text-align:center;color:var(--ink-muted);">Tidak ada rumusan CP yang cocok dengan pencarian.</div></div>`}

      ${renderPrintSignature()}
    `;
  }

  // ==================== VIEW 3: TP ====================
  function viewTP() {
    const q = ui.tpSearch.trim().toLowerCase();
    const list = getGradeTps(ui.grade).filter(tp => {
      if (ui.tpSemesterFilter !== "all" && String(tp.semester) !== String(ui.tpSemesterFilter)) return false;
      if (ui.tpElemenFilter !== "all" && tp.elemenId !== ui.tpElemenFilter) return false;
      if (!q) return true;
      return [tp.code, tp.bab, tp.tp, tp.subelemen, tp.ayat, tp.lingkupMateri].join(" ").toLowerCase().includes(q);
    });

    const totalJpFiltered = sumJp(list);

    const rows = list.map(tp => {
      const el = getElemenById(tp.elemenId);
      return `
        <tr>
          <td class="center"><span class="badge-code">${esc(tp.code)}</span></td>
          <td class="center"><span class="badge ${tp.semester === 1 ? 'badge-el-1' : 'badge-gold'}">Smt ${tp.semester}</span></td>
          <td>
            <span class="badge ${el.badgeClass}">${esc(el.nama)}</span>
            <div class="cell-sub">${esc(tp.subelemen)}</div>
          </td>
          <td>
            <div class="cell-title">${esc(tp.bab)}</div>
            <div style="margin-top:3px;">${esc(tp.tp)}</div>
            <div class="cell-sub"><strong>Materi:</strong> ${esc(tp.lingkupMateri)}</div>
            ${tp.ayat ? `<span class="verse-pill">📖 ${esc(tp.ayat)}</span>` : ""}
          </td>
          <td style="font-size:12px;color:var(--ink-secondary);">${esc(tp.dimensiP5)}</td>
          <td class="center"><strong>${tp.jp} JP</strong></td>
          <td class="actions-col">
            <div class="actions-group">
              <button class="btn btn-sm btn-icon" title="Edit TP" data-edit-tp="${tp.id}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="btn btn-sm btn-icon btn-danger" title="Hapus TP" data-del-tp="${tp.id}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    return `
      ${renderPrintHeader(`TUJUAN PEMBELAJARAN (TP) — KELAS ${GRADE_ROMAN[ui.grade]}`, `Fase D • ${state.identity.mapel}`)}

      <div class="toolbar no-print">
        <div class="toolbar-group">
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" class="input" id="tpSearchInput" placeholder="Cari kode, bab, TP, ayat..." value="${esc(ui.tpSearch)}">
          </div>
          <select class="select" id="tpSemFilter">
            <option value="all" ${ui.tpSemesterFilter === "all" ? "selected" : ""}>Semua Semester</option>
            <option value="1" ${ui.tpSemesterFilter === "1" ? "selected" : ""}>Semester 1 (Ganjil)</option>
            <option value="2" ${ui.tpSemesterFilter === "2" ? "selected" : ""}>Semester 2 (Genap)</option>
          </select>
          <select class="select" id="tpElFilter">
            <option value="all" ${ui.tpElemenFilter === "all" ? "selected" : ""}>Semua Elemen</option>
            ${state.elemen.map(el => `<option value="${el.id}" ${ui.tpElemenFilter === el.id ? "selected" : ""}>${esc(el.nama)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-group">
          ${uploadBtnHtml("tp")}
          <button class="btn btn-primary pengawas-hide" id="btnAddTp">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Tambah TP Baru
          </button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Daftar Tujuan Pembelajaran — Kelas ${GRADE_ROMAN[ui.grade]}</h3>
            <div class="card-subtitle">Menampilkan ${list.length} TP dengan total ${totalJpFiltered} JP</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="center" style="width:62px;">Kode</th>
                <th class="center" style="width:74px;">Smt</th>
                <th style="width:190px;">Elemen &amp; Subelemen</th>
                <th>Bab, Rumusan Tujuan Pembelajaran &amp; Referensi Alkitab</th>
                <th style="width:155px;">Dimensi P5</th>
                <th class="center" style="width:72px;">JP</th>
                <th class="actions-col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="7" class="center" style="padding:28px;color:var(--ink-muted);">Belum ada TP yang cocok dengan filter.</td></tr>`}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="5" style="text-align:right;">Total Alokasi Waktu Ditampilkan</td>
                <td class="center">${totalJpFiltered} JP</td>
                <td class="actions-col"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      ${renderPrintSignature()}
    `;
  }

  // ==================== VIEW 4: ATP ====================
  function viewATP() {
    const tps = getGradeTps(ui.grade);
    let cumJp = 0;
    const rows = tps.map((tp, idx) => {
      const el = getElemenById(tp.elemenId);
      cumJp += Number(tp.jp) || 0;
      const semTps = tps.filter(x => x.semester === tp.semester);
      const posInSem = semTps.findIndex(x => x.id === tp.id);
      return `
        <tr>
          <td class="center" style="width:42px;font-weight:700;">${idx + 1}</td>
          <td class="center">
            <span class="badge-code">${esc(tp.code)}</span>
            <div style="margin-top:4px;"><span class="badge ${tp.semester === 1 ? 'badge-el-1' : 'badge-gold'}">Smt ${tp.semester}</span></div>
          </td>
          <td>
            <span class="badge ${el.badgeClass}">${esc(el.nama)}</span>
            <div class="cell-sub">${esc(tp.subelemen)}</div>
          </td>
          <td>
            <div class="cell-title">${esc(tp.bab)}</div>
            <div style="margin-top:2px;">${esc(tp.tp)}</div>
            <div class="cell-sub"><strong>Indikator:</strong> ${esc(tp.indikator)}</div>
          </td>
          <td style="font-size:12px;">
            <div><strong>P5:</strong> ${esc(tp.dimensiP5)}</div>
            <div style="margin-top:4px;"><strong>Asesmen:</strong> ${esc(tp.asesmen)}</div>
            <div style="margin-top:4px;color:var(--ink-muted);"><strong>Sumber:</strong> ${esc(tp.sumber)}</div>
          </td>
          <td class="center">
            <strong>${tp.jp} JP</strong>
            <div class="cell-sub">Kum: ${cumJp}</div>
          </td>
          <td class="actions-col">
            <div class="actions-group">
              <button class="btn btn-sm btn-icon" title="Naikkan urutan" ${posInSem === 0 ? "disabled" : ""} data-move-tp="${tp.id}|-1">↑</button>
              <button class="btn btn-sm btn-icon" title="Turunkan urutan" ${posInSem === semTps.length - 1 ? "disabled" : ""} data-move-tp="${tp.id}|1">↓</button>
              <button class="btn btn-sm btn-icon" title="Edit ATP/TP" data-edit-tp="${tp.id}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    return `
      ${renderPrintHeader(`ALUR TUJUAN PEMBELAJARAN (ATP) — KELAS ${GRADE_ROMAN[ui.grade]}`, `Fase D • ${state.identity.mapel}`)}

      <div class="callout no-print">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
        <div>Gunakan tombol panah <strong>↑ / ↓</strong> untuk mengatur urutan alur pembelajaran dalam tiap semester. Perubahan urutan otomatis tersinkronisasi ke <strong>Program Tahunan (Prota)</strong> dan <strong>Program Semester (Prosem)</strong>.</div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Alur Tujuan Pembelajaran — Kelas ${GRADE_ROMAN[ui.grade]}</h3>
            <div class="card-subtitle">Total ${tps.length} TP berurutan • Akumulasi ${cumJp} JP per tahun</div>
          </div>
          <div class="toolbar-group no-print pengawas-hide">
            ${uploadBtnHtml("atp")}
            <button class="btn btn-sm btn-primary" id="btnAddTpFromAtp">+ Tambah TP ke Alur</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="center">No</th>
                <th class="center" style="width:76px;">Kode / Smt</th>
                <th style="width:170px;">Elemen &amp; Subelemen</th>
                <th>Tujuan Pembelajaran &amp; Indikator Ketercapaian</th>
                <th style="width:230px;">Dimensi P5, Asesmen &amp; Sumber</th>
                <th class="center" style="width:82px;">Alokasi / Kum.</th>
                <th class="actions-col">Urutan</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="5" style="text-align:right;">Total Akumulasi Alokasi Waktu Tahunan Kelas ${GRADE_ROMAN[ui.grade]}</td>
                <td class="center">${cumJp} JP</td>
                <td class="actions-col"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      ${renderPrintSignature()}
    `;
  }

  // ==================== VIEW 5: KKTP ====================
  function viewKKTP() {
    const tps = getGradeTps(ui.grade).filter(t =>
      ui.kktpSemesterFilter === "all" || String(t.semester) === String(ui.kktpSemesterFilter)
    );

    const modeLabels = {
      rubrik: "Pendekatan Rubrik (4 Level)",
      deskripsi: "Pendekatan Deskripsi Kriteria",
      interval: "Pendekatan Interval Nilai"
    };

    let bodyHtml = "";

    if (ui.kktpMode === "rubrik") {
      bodyHtml = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="center" style="width:60px;">Kode</th>
                <th style="width:210px;">Tujuan Pembelajaran</th>
                <th>Baru Berkembang</th>
                <th>Layak</th>
                <th>Cakap (Tuntas)</th>
                <th>Mahir</th>
                <th class="actions-col">Edit</th>
              </tr>
            </thead>
            <tbody>
              ${tps.map(tp => {
                const k = ensureKktp(tp);
                return `
                  <tr>
                    <td class="center"><span class="badge-code">${esc(tp.code)}</span><div class="cell-sub">Smt ${tp.semester}</div></td>
                    <td><div class="cell-title">${esc(tp.bab)}</div><div class="cell-sub">${esc(tp.ayat)}</div></td>
                    <td class="kktp-level-1" style="font-size:12px;">${esc(k.rubrik.baru)}</td>
                    <td class="kktp-level-2" style="font-size:12px;">${esc(k.rubrik.layak)}</td>
                    <td class="kktp-level-3" style="font-size:12px;">${esc(k.rubrik.cakap)}</td>
                    <td class="kktp-level-4" style="font-size:12px;">${esc(k.rubrik.mahir)}</td>
                    <td class="actions-col">
                      <button class="btn btn-sm btn-icon" data-edit-kktp="${tp.id}" title="Edit KKTP">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
    } else if (ui.kktpMode === "deskripsi") {
      bodyHtml = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="center" style="width:60px;">Kode</th>
                <th style="width:220px;">Tujuan Pembelajaran</th>
                <th>Deskripsi Kriteria Ketercapaian</th>
                <th class="center" style="width:140px;">Status Target</th>
                <th class="actions-col">Edit</th>
              </tr>
            </thead>
            <tbody>
              ${tps.map(tp => {
                const k = ensureKktp(tp);
                return k.deskripsi.map((d, di) => `
                  <tr>
                    ${di === 0 ? `<td class="center" rowspan="${k.deskripsi.length}"><span class="badge-code">${esc(tp.code)}</span><div class="cell-sub">Smt ${tp.semester}</div></td>` : ""}
                    ${di === 0 ? `<td rowspan="${k.deskripsi.length}"><div class="cell-title">${esc(tp.bab)}</div><div class="cell-sub">${esc(tp.tp)}</div></td>` : ""}
                    <td>${esc(d.teks)}</td>
                    <td class="center">
                      <button class="kktp-check ${d.memadai ? 'memadai' : 'belum'}" data-toggle-desk="${tp.id}|${di}">
                        ${d.memadai ? '✓ Memadai' : '✗ Belum'}
                      </button>
                    </td>
                    ${di === 0 ? `
                      <td class="actions-col" rowspan="${k.deskripsi.length}">
                        <button class="btn btn-sm btn-icon" data-edit-kktp="${tp.id}" title="Edit Kriteria">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </button>
                      </td>` : ""}
                  </tr>
                `).join("");
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="center" style="width:60px;">Kode</th>
                <th style="width:200px;">Tujuan Pembelajaran</th>
                <th class="center" style="width:68px;">KKM</th>
                <th>0–40% (Belum Mencapai)</th>
                <th>41–65% (Remedial Sebagian)</th>
                <th>66–85% (Tuntas / Baik)</th>
                <th>86–100% (Tuntas / Pengayaan)</th>
                <th class="actions-col">Edit</th>
              </tr>
            </thead>
            <tbody>
              ${tps.map(tp => {
                const k = ensureKktp(tp);
                return `
                  <tr>
                    <td class="center"><span class="badge-code">${esc(tp.code)}</span><div class="cell-sub">Smt ${tp.semester}</div></td>
                    <td><div class="cell-title">${esc(tp.bab)}</div></td>
                    <td class="center"><strong>${k.interval.kkm}</strong></td>
                    <td class="kktp-level-1" style="font-size:12px;">${esc(k.interval.b1)}</td>
                    <td class="kktp-level-2" style="font-size:12px;">${esc(k.interval.b2)}</td>
                    <td class="kktp-level-3" style="font-size:12px;">${esc(k.interval.b3)}</td>
                    <td class="kktp-level-4" style="font-size:12px;">${esc(k.interval.b4)}</td>
                    <td class="actions-col">
                      <button class="btn btn-sm btn-icon" data-edit-kktp="${tp.id}" title="Edit Interval">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    return `
      ${renderPrintHeader(`KRITERIA KETERCAPAIAN TUJUAN PEMBELAJARAN (KKTP)`, `Kelas ${GRADE_ROMAN[ui.grade]} • ${modeLabels[ui.kktpMode]}`)}

      <div class="toolbar no-print">
        <div class="tabs" style="margin-bottom:0;border-bottom:none;">
          <button class="tab-btn ${ui.kktpMode === "rubrik" ? "active" : ""}" data-kktp-mode="rubrik">Rubrik (4 Level)</button>
          <button class="tab-btn ${ui.kktpMode === "deskripsi" ? "active" : ""}" data-kktp-mode="deskripsi">Deskripsi Kriteria</button>
          <button class="tab-btn ${ui.kktpMode === "interval" ? "active" : ""}" data-kktp-mode="interval">Interval Nilai</button>
        </div>
        <div class="toolbar-group">
          ${uploadBtnHtml("kktp")}
          <select class="select" id="kktpSemFilter">
            <option value="all" ${ui.kktpSemesterFilter === "all" ? "selected" : ""}>Semua Semester</option>
            <option value="1" ${ui.kktpSemesterFilter === "1" ? "selected" : ""}>Semester 1 (Ganjil)</option>
            <option value="2" ${ui.kktpSemesterFilter === "2" ? "selected" : ""}>Semester 2 (Genap)</option>
          </select>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">KKTP — ${modeLabels[ui.kktpMode]} (Kelas ${GRADE_ROMAN[ui.grade]})</h3>
            <div class="card-subtitle">Panduan Asesmen Kurikulum Merdeka • Klik ikon pensil untuk menyesuaikan kriteria per TP</div>
          </div>
        </div>
        ${bodyHtml}
      </div>

      ${renderPrintSignature()}
    `;
  }

  // ==================== VIEW 6: PROTA ====================
  function viewProta() {
    const s1 = getGradeTps(ui.grade, 1);
    const s2 = getGradeTps(ui.grade, 2);
    const jp1 = sumJp(s1);
    const jp2 = sumJp(s2);
    const w1 = countEffectiveWeeks(ui.grade, 1);
    const w2 = countEffectiveWeeks(ui.grade, 2);
    const target1 = w1 * (Number(state.identity.alokasiMinggu) || 2);
    const target2 = w2 * (Number(state.identity.alokasiMinggu) || 2);

    function renderSemRows(list, startNo) {
      return list.map((tp, i) => {
        const el = getElemenById(tp.elemenId);
        return `
          <tr>
            <td class="center" style="width:42px;">${startNo + i}</td>
            <td class="center"><span class="badge-code">${esc(tp.code)}</span></td>
            <td><span class="badge ${el.badgeClass}">${esc(el.nama)}</span><div class="cell-sub">${esc(tp.subelemen)}</div></td>
            <td>
              <div class="cell-title">${esc(tp.bab)}</div>
              <div style="margin-top:2px;">${esc(tp.tp)}</div>
            </td>
            <td class="center" style="width:110px;">
              ${isPengawas()
                ? `<strong>${tp.jp} JP</strong>`
                : `<input type="number" min="1" max="24" class="input no-print" style="width:66px;text-align:center;padding:4px 6px;font-weight:700;" value="${tp.jp}" data-prota-jp="${tp.id}"><span class="print-only"><strong>${tp.jp} JP</strong></span>`
              }
            </td>
            <td class="center" style="width:90px;font-size:12px;">Smt ${tp.semester}</td>
          </tr>
        `;
      }).join("");
    }

    return `
      ${renderPrintHeader(`PROGRAM TAHUNAN (PROTA) — KELAS ${GRADE_ROMAN[ui.grade]}`, `Tahun Ajaran ${state.identity.tahunAjaran} • Fase D`)}

      <div class="kpi-grid no-print">
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Semester 1 (Ganjil)</div>
            <div class="kpi-value">${jp1} <span style="font-size:15px;">JP</span></div>
            <div class="kpi-meta">${w1} pekan efektif • Target ${target1} JP</div>
          </div>
          <span class="badge ${jp1 === target1 ? 'badge-ok' : 'badge-warn'}">${jp1 === target1 ? '✓ Pas' : (jp1 < target1 ? 'Kurang ' + (target1 - jp1) : 'Lebih ' + (jp1 - target1))}</span>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Semester 2 (Genap)</div>
            <div class="kpi-value">${jp2} <span style="font-size:15px;">JP</span></div>
            <div class="kpi-meta">${w2} pekan efektif • Target ${target2} JP</div>
          </div>
          <span class="badge ${jp2 === target2 ? 'badge-ok' : 'badge-warn'}">${jp2 === target2 ? '✓ Pas' : (jp2 < target2 ? 'Kurang ' + (target2 - jp2) : 'Lebih ' + (jp2 - target2))}</span>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Total Intrakurikuler</div>
            <div class="kpi-value">${jp1 + jp2} <span style="font-size:15px;">JP</span></div>
            <div class="kpi-meta">${s1.length + s2.length} TP • ${w1 + w2} minggu efektif</div>
          </div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Alokasi P5 (Referensi)</div>
            <div class="kpi-value">${(w1 + w2) * (Number(state.identity.p5Minggu) || 1)} <span style="font-size:15px;">JP</span></div>
            <div class="kpi-meta">Total + P5: ${(jp1 + jp2) + ((w1 + w2) * (Number(state.identity.p5Minggu) || 1))} JP/thn</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Program Tahunan — Kelas ${GRADE_ROMAN[ui.grade]} (TA ${esc(state.identity.tahunAjaran)})</h3>
            <div class="card-subtitle">Ubah angka JP langsung di kolom Alokasi Waktu; perubahan otomatis memperbarui TP, ATP, dan Prosem.</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="center">No</th>
                <th class="center">Kode</th>
                <th style="width:190px;">Elemen &amp; Subelemen</th>
                <th>Materi Pokok &amp; Tujuan Pembelajaran</th>
                <th class="center">Alokasi (JP)</th>
                <th class="center">Semester</th>
              </tr>
            </thead>
            <tbody>
              <tr class="subtotal-row">
                <td colspan="6">SEMESTER 1 (GANJIL) — ${w1} Pekan Efektif × ${state.identity.alokasiMinggu} JP = ${target1} JP</td>
              </tr>
              ${renderSemRows(s1, 1)}
              <tr class="subtotal-row">
                <td colspan="4" style="text-align:right;">Subtotal Semester 1</td>
                <td class="center">${jp1} JP</td>
                <td class="center">${s1.length} TP</td>
              </tr>
              <tr class="subtotal-row">
                <td colspan="6">SEMESTER 2 (GENAP) — ${w2} Pekan Efektif × ${state.identity.alokasiMinggu} JP = ${target2} JP</td>
              </tr>
              ${renderSemRows(s2, s1.length + 1)}
              <tr class="subtotal-row">
                <td colspan="4" style="text-align:right;">Subtotal Semester 2</td>
                <td class="center">${jp2} JP</td>
                <td class="center">${s2.length} TP</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colspan="4" style="text-align:right;">JUMLAH TOTAL PROGRAM TAHUNAN (INTRAKURIKULER)</td>
                <td class="center">${jp1 + jp2} JP</td>
                <td class="center">${w1 + w2} mg</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      ${renderPrintSignature()}
    `;
  }

  // ==================== VIEW 7: PROSEM ====================
  function viewProsem() {
    const sem = ui.semester;
    const months = window.SIPAK_DATA.PROSEM_MONTHS[sem];
    const { weeks, schedule } = ensureProsemStructures(ui.grade, sem);
    const tps = getGradeTps(ui.grade, sem);
    const effWeeks = countEffectiveWeeks(ui.grade, sem);
    const jpPerWeek = Number(state.identity.alokasiMinggu) || 2;
    const targetJp = effWeeks * jpPerWeek;

    // Week headers
    const monthHeaders = months.map(m => `<th class="month-hdr" colspan="${m.weeks}">${esc(m.nama)}</th>`).join("");
    const weekHeaders = months.map(m => {
      let html = "";
      for (let w = 1; w <= m.weeks; w++) {
        const wkKey = `${m.key}-${w}`;
        const st = weeks[wkKey] || "efektif";
        const isBlocked = st !== "efektif";
        html += `<th class="week-hdr ${isBlocked ? "blocked" : ""}" title="${esc(m.nama)} Minggu ${w}: ${WEEK_STATUS_LABELS[st].label}">${w}</th>`;
      }
      return html;
    }).join("");

    // TP rows
    const colTotals = {};
    let totalTargetTp = 0;
    let totalScheduled = 0;

    const rows = tps.map(tp => {
      const tpRow = schedule[tp.id] || {};
      totalTargetTp += Number(tp.jp) || 0;
      let rowScheduled = 0;

      const weekCells = months.map(m => {
        let html = "";
        for (let w = 1; w <= m.weeks; w++) {
          const wkKey = `${m.key}-${w}`;
          const st = weeks[wkKey] || "efektif";
          if (st !== "efektif") {
            const cls = st === "sts" ? "blocked blocked-sts" : st === "sas" ? "blocked blocked-sas" : "blocked";
            html += `<td class="week-cell ${cls}" title="${WEEK_STATUS_LABELS[st].label}">${WEEK_STATUS_LABELS[st].short}</td>`;
          } else {
            const val = Number(tpRow[wkKey]) || 0;
            rowScheduled += val;
            colTotals[wkKey] = (colTotals[wkKey] || 0) + val;
            html += `<td class="week-cell ${val > 0 ? "filled" : ""}" data-cell-tp="${tp.id}" data-cell-wk="${wkKey}" title="Klik untuk atur JP (${esc(m.nama)} M${w})">${val > 0 ? val : ""}</td>`;
          }
        }
        return html;
      }).join("");

      totalScheduled += rowScheduled;
      const diff = rowScheduled - (Number(tp.jp) || 0);
      const statusBadge = diff === 0
        ? `<span class="badge badge-ok" style="font-size:10px;padding:1px 6px;">Pas</span>`
        : diff < 0
          ? `<span class="badge badge-warn" style="font-size:10px;padding:1px 6px;">${diff}</span>`
          : `<span class="badge badge-err" style="font-size:10px;padding:1px 6px;">+${diff}</span>`;

      return `
        <tr>
          <td class="tp-cell">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="badge-code">${esc(tp.code)}</span>
              ${statusBadge}
            </div>
            <div style="font-weight:600;color:var(--primary-dark);margin-top:3px;font-size:11.8px;">${esc(tp.bab)}</div>
          </td>
          <td class="jp-cell">${tp.jp}</td>
          <td class="jp-cell" style="color:${diff === 0 ? 'var(--sage)' : (diff < 0 ? 'var(--amber)' : 'var(--rose)')};">${rowScheduled}</td>
          ${weekCells}
        </tr>
      `;
    }).join("");

    // Footer column totals
    const footerCells = months.map(m => {
      let html = "";
      for (let w = 1; w <= m.weeks; w++) {
        const wkKey = `${m.key}-${w}`;
        const st = weeks[wkKey] || "efektif";
        const t = colTotals[wkKey] || 0;
        if (st !== "efektif") {
          html += `<td style="color:#9E3A47;">—</td>`;
        } else {
          html += `<td style="color:${t === jpPerWeek ? 'var(--sage)' : t > jpPerWeek ? 'var(--rose)' : 'var(--ink-muted)'};">${t || ""}</td>`;
        }
      }
      return html;
    }).join("");

    // Calendar config grid
    const calendarConfigHtml = ui.prosemShowCalendar ? `
      <div class="card mb-16 no-print">
        <div class="card-header">
          <div>
            <h3 class="card-title">Atur Kalender Pekan Efektif — Semester ${sem} (${sem === 1 ? "Ganjil" : "Genap"})</h3>
            <div class="card-subtitle">Klik setiap pekan untuk mengganti status: Efektif → STS → SAS/SAT → Ujian Sekolah → Libur</div>
          </div>
          <span class="badge badge-ok">${effWeeks} Pekan Efektif = ${targetJp} JP</span>
        </div>
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;">
            ${months.map(m => `
              <div style="border:1px solid var(--border);border-radius:8px;padding:10px;background:#FAF9F5;">
                <div style="font-weight:700;font-size:12.5px;color:var(--primary-dark);margin-bottom:8px;">${esc(m.nama)}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${Array.from({ length: m.weeks }, (_, i) => {
                    const w = i + 1;
                    const wkKey = `${m.key}-${w}`;
                    const st = weeks[wkKey] || "efektif";
                    return `
                      <button class="week-chip ${WEEK_STATUS_LABELS[st].cls}" data-toggle-week="${wkKey}">
                        <span>M${w}</span>
                        <span style="font-size:9.5px;opacity:0.85;">${WEEK_STATUS_LABELS[st].label}</span>
                      </button>
                    `;
                  }).join("")}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    ` : "";

    return `
      ${renderPrintHeader(`PROGRAM SEMESTER (PROSEM) — KELAS ${GRADE_ROMAN[ui.grade]}`, `Semester ${sem} (${sem === 1 ? "Ganjil" : "Genap"}) • Tahun Ajaran ${state.identity.tahunAjaran}`)}

      <div class="toolbar no-print">
        <div class="toolbar-group">
          <div class="segmented" role="group" aria-label="Pilih Semester">
            <button data-sem="1" class="${sem === 1 ? "active" : ""}">Semester 1 (Ganjil)</button>
            <button data-sem="2" class="${sem === 2 ? "active" : ""}">Semester 2 (Genap)</button>
          </div>
          <span class="badge badge-ok" style="padding:6px 11px;">${effWeeks} Pekan Efektif • Target ${targetJp} JP</span>
        </div>
        <div class="toolbar-group pengawas-hide">
          <button class="btn btn-sm" id="btnToggleCalendar">
            ${ui.prosemShowCalendar ? "Tutup" : "Atur"} Pekan Efektif
          </button>
          <button class="btn btn-sm btn-sage" id="btnAutoProsem">Distribusi Otomatis</button>
          <button class="btn btn-sm btn-danger" id="btnClearProsem">Kosongkan</button>
        </div>
      </div>

      ${calendarConfigHtml}

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Matriks Program Semester ${sem} (${sem === 1 ? "Ganjil" : "Genap"}) — Kelas ${GRADE_ROMAN[ui.grade]}</h3>
            <div class="card-subtitle">Klik sel pekan efektif untuk mengisi JP (siklus: kosong → ${jpPerWeek} JP → 1 JP → kosong). Total Terjadwal: <strong>${totalScheduled} / ${totalTargetTp} JP</strong></div>
          </div>
        </div>
        <div class="table-wrap" style="padding:0 0 8px;">
          <table class="prosem-table">
            <thead>
              <tr>
                <th rowspan="2" style="text-align:left;padding:8px 10px;">Kode &amp; Materi Pokok / TP</th>
                <th rowspan="2" style="width:44px;">Target<br>JP</th>
                <th rowspan="2" style="width:44px;">Isi<br>JP</th>
                ${monthHeaders}
              </tr>
              <tr>
                ${weekHeaders}
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
            <tfoot>
              <tr>
                <td style="text-align:right;padding-right:10px;">Total JP per Pekan</td>
                <td>${totalTargetTp}</td>
                <td>${totalScheduled}</td>
                ${footerCells}
              </tr>
            </tfoot>
          </table>
        </div>
        <div style="padding:8px 18px 16px;">
          <div class="legend-row">
            <span class="legend-item"><span class="legend-swatch" style="background:#244E82;border-color:#244E82;"></span> Terjadwal (JP)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:repeating-linear-gradient(-45deg,#FDF3E3,#FDF3E3 3px,#F5DFB6 3px,#F5DFB6 6px);"></span> STS (Sumatif Tengah Smt)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:repeating-linear-gradient(-45deg,#EAEFF7,#EAEFF7 3px,#CFDCEF 3px,#CFDCEF 6px);"></span> SAS/SAT (Sumatif Akhir)</span>
            <span class="legend-item"><span class="legend-swatch" style="background:repeating-linear-gradient(-45deg,#F8ECEE,#F8ECEE 3px,#EED4D9 3px,#EED4D9 6px);"></span> LBR / US (Libur / Ujian Sekolah)</span>
          </div>
        </div>
      </div>

      ${renderPrintSignature()}
    `;
  }

  // ==================== VIEW 8: IDENTITAS & BACKUP ====================
  function viewIdentitas() {
    const id = state.identity;
    return `
      <div class="grid-main-side">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Identitas Sekolah, Guru &amp; Kop Surat</h3>
              <div class="card-subtitle">Data ini otomatis tampil di seluruh dokumen cetak PDF, Word, dan Excel.</div>
            </div>
          </div>
          <div class="card-body">
            <form id="identityForm" class="form-grid">
              <div class="form-field">
                <label>Pemerintah / Yayasan</label>
                <input class="input" name="instansi" value="${esc(id.instansi)}">
              </div>
              <div class="form-field">
                <label>Dinas Pendidikan</label>
                <input class="input" name="dinas" value="${esc(id.dinas)}">
              </div>
              <div class="form-field">
                <label>Nama Sekolah *</label>
                <input class="input" name="sekolah" required value="${esc(id.sekolah)}">
              </div>
              <div class="form-field">
                <label>NPSN</label>
                <input class="input" name="npsn" value="${esc(id.npsn)}">
              </div>
              <div class="form-field full">
                <label>Alamat &amp; Kontak Sekolah</label>
                <input class="input" name="alamat" value="${esc(id.alamat)}">
              </div>
              <div class="form-field">
                <label>Mata Pelajaran</label>
                <input class="input" name="mapel" value="${esc(id.mapel)}">
              </div>
              <div class="form-field">
                <label>Tahun Ajaran</label>
                <input class="input" name="tahunAjaran" value="${esc(id.tahunAjaran)}" placeholder="2026/2027">
              </div>
              <div class="form-field">
                <label>Alokasi Intrakurikuler (JP / Minggu)</label>
                <input type="number" min="1" max="10" class="input" name="alokasiMinggu" value="${esc(id.alokasiMinggu)}">
              </div>
              <div class="form-field">
                <label>Alokasi P5 (JP / Minggu)</label>
                <input type="number" min="0" max="6" class="input" name="p5Minggu" value="${esc(id.p5Minggu)}">
              </div>
              <div class="form-field">
                <label>Nama Kepala Sekolah</label>
                <input class="input" name="kepalaSekolah" value="${esc(id.kepalaSekolah)}">
              </div>
              <div class="form-field">
                <label>NIP Kepala Sekolah</label>
                <input class="input" name="nipKepsek" value="${esc(id.nipKepsek)}">
              </div>
              <div class="form-field">
                <label>Nama Guru PAK-BP *</label>
                <input class="input" name="namaGuru" required value="${esc(id.namaGuru)}">
              </div>
              <div class="form-field">
                <label>NIP Guru PAK-BP</label>
                <input class="input" name="nipGuru" value="${esc(id.nipGuru)}">
              </div>
              <div class="form-field">
                <label>Kota Tanda Tangan</label>
                <input class="input" name="kota" value="${esc(id.kota)}">
              </div>
              <div class="form-field">
                <label>Tanggal Tanda Tangan</label>
                <input class="input" name="tanggalTtd" value="${esc(id.tanggalTtd)}" placeholder="13 Juli 2026">
              </div>
              <div class="form-field full" style="flex-direction:row;justify-content:flex-end;margin-top:6px;">
                <button type="submit" class="btn btn-primary">Simpan Identitas</button>
              </div>
            </form>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:20px;">
          ${isAdmin() ? `
          <!-- Logo Aplikasi (Khusus Master Admin) -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Logo Aplikasi</h3>
                <div class="card-subtitle">Khusus Master Admin • Tampil di sidebar &amp; halaman login</div>
              </div>
              <span class="badge badge-gold">Admin</span>
            </div>
            <div class="card-body">
              <div class="media-upload-box">
                <div class="logo-preview-frame ${appConfig.logoAplikasi && isSafeImgSrc(appConfig.logoAplikasi) ? "has-img" : ""}">
                  ${appConfig.logoAplikasi && isSafeImgSrc(appConfig.logoAplikasi)
                    ? `<img src="${esc(appConfig.logoAplikasi)}" alt="Logo Aplikasi">`
                    : `<div style="color:var(--gold);transform:scale(1.3);">${DEFAULT_BRAND_SVG}</div>`}
                </div>
                <div class="media-upload-actions">
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-primary" id="btnUploadAppLogo">Upload Logo Aplikasi</button>
                    ${appConfig.logoAplikasi ? `<button type="button" class="btn btn-sm btn-danger" id="btnResetAppLogo">Logo Bawaan</button>` : ""}
                  </div>
                  <div class="form-hint">Format PNG/JPG/WEBP/SVG. Hanya Master Admin yang dapat mengubah logo aplikasi.</div>
                </div>
              </div>
            </div>
          </div>
          ` : ""}

          <!-- Logo Dinas & Logo Sekolah (User/Guru & Master Admin) -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Logo Dinas Pendidikan &amp; Logo Sekolah</h3>
                <div class="card-subtitle">Otomatis tampil pada Kop Surat cetak PDF &amp; Word (.docx)</div>
              </div>
            </div>
            <div class="card-body">
              <div class="dual-logo-grid">
                <div>
                  <div style="font-size:12px;font-weight:700;color:var(--primary-dark);margin-bottom:8px;">Logo Dinas Pendidikan (Kiri)</div>
                  <div class="media-upload-box" style="gap:10px;">
                    <div class="logo-preview-frame ${id.logoDinas && isSafeImgSrc(id.logoDinas) ? "has-img" : ""}" style="width:68px;height:68px;">
                      ${id.logoDinas && isSafeImgSrc(id.logoDinas)
                        ? `<img src="${esc(id.logoDinas)}" alt="Logo Dinas">`
                        : `<div style="color:var(--ink-muted);font-size:10px;text-align:center;">Belum ada</div>`}
                    </div>
                    <div style="display:flex;flex-direction:column;gap:6px;">
                      <button type="button" class="btn btn-sm btn-primary" id="btnUploadDinasLogo">Upload Logo Dinas</button>
                      ${id.logoDinas ? `<button type="button" class="btn btn-sm btn-danger" id="btnResetDinasLogo">Hapus</button>` : ""}
                    </div>
                  </div>
                </div>
                <div>
                  <div style="font-size:12px;font-weight:700;color:var(--primary-dark);margin-bottom:8px;">Logo Sekolah (Kanan)</div>
                  <div class="media-upload-box" style="gap:10px;">
                    <div class="logo-preview-frame ${id.logoSekolah && isSafeImgSrc(id.logoSekolah) ? "has-img" : ""}" style="width:68px;height:68px;">
                      ${id.logoSekolah && isSafeImgSrc(id.logoSekolah)
                        ? `<img src="${esc(id.logoSekolah)}" alt="Logo Sekolah">`
                        : `<div style="color:var(--ink-muted);font-size:10px;text-align:center;">Belum ada</div>`}
                    </div>
                    <div style="display:flex;flex-direction:column;gap:6px;">
                      <button type="button" class="btn btn-sm btn-primary" id="btnUploadSchoolLogo">Upload Logo Sekolah</button>
                      ${id.logoSekolah ? `<button type="button" class="btn btn-sm btn-danger" id="btnResetSchoolLogo">Hapus</button>` : ""}
                    </div>
                  </div>
                </div>
              </div>
              <div class="form-hint" style="margin-top:10px;">Format PNG/JPG/WEBP (disarankan PNG/JPG agar ikut tersemat penuh di file Word .docx).</div>
            </div>
          </div>

          <!-- Pengaturan Tampilan / Layout Editor -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Layout Editor (Tampilan Cetak &amp; Ekspor)</h3>
                <div class="card-subtitle">Ukuran kertas, margin, jenis huruf &amp; posisi logo Kop Surat</div>
              </div>
            </div>
            <div class="card-body">
              ${renderLayoutEditorFormFields("inlineLayoutForm")}
            </div>
          </div>

          <!-- Foto Pengguna -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Foto Pengguna</h3>
                <div class="card-subtitle">Profil akun: <strong>${esc((currentSession && currentSession.username) || "-")}</strong> (${isAdmin() ? "Master Admin" : "User / Guru"})</div>
              </div>
            </div>
            <div class="card-body">
              <div class="media-upload-box">
                <div class="photo-preview-frame">
                  ${renderAvatarInner(currentSession && currentSession.foto, (currentSession && currentSession.nama) || id.namaGuru)}
                </div>
                <div class="media-upload-actions">
                  <div style="font-weight:700;color:var(--primary-dark);font-size:13.5px;">${esc((currentSession && currentSession.nama) || id.namaGuru)}</div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-primary" id="btnUploadUserPhoto">Upload Foto</button>
                    ${currentSession && currentSession.foto ? `<button type="button" class="btn btn-sm btn-danger" id="btnRemoveUserPhoto">Hapus Foto</button>` : ""}
                  </div>
                  <div class="form-hint">Format JPG/PNG/WEBP. Otomatis dipotong persegi &amp; tampil di sidebar, beranda, dan daftar pengguna.</div>
                </div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Pratinjau Kop Surat</h3>
                <div class="card-subtitle">Tampilan pada dokumen cetak PDF &amp; Word (.docx)</div>
              </div>
            </div>
            <div class="card-body">
              <div style="border-bottom:3px double #1F2937;padding-bottom:10px;">
                ${renderKopInnerHtml()}
              </div>
            </div>
          </div>

          ${canAccessBackup() ? `
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Cadangan &amp; Pulihkan Data</h3>
                <div class="card-subtitle">${isAdmin() ? "Master Admin • Arsip & pemulihan Master Template" : "Ketua MGMP • Arsip & pemulihan ruang kerja MGMP Anda"}</div>
              </div>
            </div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:10px;">
              <button class="btn btn-primary" id="btnBackupJson2" style="width:100%;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                Unduh Backup JSON (.json)
              </button>
              <button class="btn" id="btnRestoreJson" style="width:100%;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                Pulihkan dari File JSON
              </button>
              ${isAdmin() ? `
              <hr style="border:none;border-top:1px solid var(--border);margin:6px 0;">
              <button class="btn btn-danger" id="btnResetDefault" style="width:100%;">
                Reset Master Template ke Data Awal
              </button>
              <div class="form-hint">Perhatian (Master Admin): Reset hanya mengembalikan Master Template; ruang kerja guru yang sudah disalin tidak tertimpa.</div>
              ` : `
              <div class="form-hint">Backup/Restore ini hanya berlaku untuk data lokal MGMP Anda sendiri (tidak memengaruhi Master Template).</div>
              `}
            </div>
          </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  // ==================== VIEW: MODUL AJAR (PEMBELAJARAN MENDALAM) ====================
  function viewModulAjar() {
    if (!window.SIAP_MODUL) {
      return `<div class="card"><div class="card-body">Modul generator Pembelajaran Mendalam belum termuat.</div></div>`;
    }
    const gradeTps = getGradeTps(ui.grade);
    const activeTp = ui.modulTpId ? gradeTps.find(t => t.id === ui.modulTpId) : null;

    if (activeTp) {
      return viewModulDetail(activeTp);
    }

    const q = ui.modulSearch.trim().toLowerCase();
    const filtered = gradeTps.filter(tp => {
      if (ui.modulSemesterFilter !== "all" && String(tp.semester) !== String(ui.modulSemesterFilter)) return false;
      if (!q) return true;
      return [tp.code, tp.bab, tp.tp, tp.ayat, tp.subelemen].join(" ").toLowerCase().includes(q);
    });

    const cards = filtered.map(tp => {
      const m = ensureModul(tp);
      const el = getElemenById(tp.elemenId);
      return `
        <div class="modul-card">
          <div class="modul-card-head">
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="badge-code">${esc(tp.code)}</span>
              <span class="badge ${tp.semester === 1 ? 'badge-el-1' : 'badge-gold'}">Smt ${tp.semester}</span>
            </div>
            <span class="badge ${m.customized ? 'badge-ok' : 'badge-el-4'}" style="font-size:10.5px;">
              ${m.customized ? '✓ Disesuaikan' : 'Otomatis'}
            </span>
          </div>
          <h4>${esc(tp.bab)}</h4>
          <p>${esc(tp.tp)}</p>
          <div class="modul-card-meta">
            <span class="badge ${el.badgeClass}" style="font-size:10.5px;">${esc(el.nama)}</span>
            <span class="badge" style="background:var(--bg-subtle);color:var(--ink-secondary);font-size:10.5px;">${m.dpl.length} DPL</span>
            <span class="badge" style="background:var(--bg-subtle);color:var(--ink-secondary);font-size:10.5px;">${tp.jp} JP / ${m.pertemuan} Pert.</span>
            ${m.videos.length ? `<span class="badge badge-el-3" style="font-size:10.5px;">▶ ${m.videos.length} Video</span>` : ""}
            ${(m.pptLink || m.pptSlides.length) ? `<span class="badge badge-gold" style="font-size:10.5px;">PPT${m.pptSlides.length ? ` (${m.pptSlides.length})` : ""}</span>` : ""}
          </div>
          <div style="font-size:11.2px;color:var(--ink-muted);">
            <strong>Model:</strong> ${esc(m.praktikPedagogis)}
          </div>
          <div class="modul-card-foot">
            <button class="btn btn-sm btn-primary" data-open-modul="${tp.id}|preview">Buka Modul</button>
            <button class="btn btn-sm pengawas-hide" data-open-modul="${tp.id}|edit">Edit</button>
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="callout callout-navy no-print">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
        <div>
          <strong>Format Terbaru Pembelajaran Mendalam (Deep Learning) Kemendikdasmen:</strong>
          Setiap TP otomatis memiliki draf Modul Ajar lengkap mencakup <em>Identifikasi Murid &amp; Materi</em>, <strong>8 Dimensi Profil Lulusan (DPL)</strong>, <em>4 Pilar Desain Pembelajaran</em>, tahapan <strong>Memahami – Mengaplikasi – Merefleksi</strong> (<em>Berkesadaran, Bermakna, Menggembirakan</em>), <em>Asesmen Awal/Proses/Akhir</em>, serta <em>Lampiran LKPD &amp; Rubrik KKTP</em>.
        </div>
      </div>

      <div class="toolbar no-print">
        <div class="toolbar-group">
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" class="input" id="modulSearchInput" placeholder="Cari bab, kode TP, ayat..." value="${esc(ui.modulSearch)}">
          </div>
          <select class="select" id="modulSemFilter">
            <option value="all" ${ui.modulSemesterFilter === "all" ? "selected" : ""}>Semua Semester</option>
            <option value="1" ${ui.modulSemesterFilter === "1" ? "selected" : ""}>Semester 1 (Ganjil)</option>
            <option value="2" ${ui.modulSemesterFilter === "2" ? "selected" : ""}>Semester 2 (Genap)</option>
          </select>
        </div>
        <span class="badge badge-ok" style="padding:6px 12px;">Kelas ${GRADE_ROMAN[ui.grade]} • ${filtered.length} Modul Tersedia</span>
      </div>

      <div class="modul-grid">
        ${cards || `<div class="card"><div class="card-body" style="color:var(--ink-muted);">Tidak ada modul ajar yang cocok dengan pencarian.</div></div>`}
      </div>
    `;
  }

  function viewModulDetail(tp) {
    const id = state.identity;
    const m = ensureModul(tp);
    const k = ensureKktp(tp);
    const el = getElemenById(tp.elemenId);
    const dplList = window.SIAP_MODUL.DPL_LIST;
    const prinsipList = window.SIAP_MODUL.PRINSIP_LIST;

    const topBar = `
      <div class="toolbar no-print">
        <div class="toolbar-group">
          <button class="btn btn-sm" id="btnBackModulList">
            ← Kembali ke Daftar Modul
          </button>
          <span class="badge-code">${esc(tp.code)}</span>
          <span class="badge ${m.customized ? 'badge-ok' : 'badge-gold'}">${m.customized ? 'Sudah Disesuaikan' : 'Draf Otomatis'}</span>
        </div>
        <div class="toolbar-group pengawas-hide">
          <button class="btn btn-sm" id="btnRegenModul" title="Buat ulang dari data terbaru CP/TP/KKTP">↻ Buat Ulang Otomatis</button>
          <button class="btn btn-sm btn-sage" id="btnPptxModul" title="Unduh PowerPoint (.pptx) Materi Ajar per Bab">Ekspor PPT (.pptx)</button>
          <button class="btn btn-sm btn-gold" id="btnPrintModul">Cetak / PDF</button>
          <button class="btn btn-sm btn-primary" id="btnWordModul">Ekspor Word (.doc)</button>
        </div>
      </div>

      <div class="tabs no-print">
        <button class="tab-btn ${ui.modulTab === "preview" ? "active" : ""}" data-modul-tab="preview">Pratinjau Dokumen Resmi</button>
        <button class="tab-btn pengawas-hide ${ui.modulTab === "edit" ? "active" : ""}" data-modul-tab="edit">Edit Isi Modul Ajar</button>
      </div>
    `;

    if (ui.modulTab === "edit" && !isPengawas()) {
      return `
        ${topBar}
        <form id="modulEditorForm">
          <div class="modul-editor-group">
            <h4>A &amp; B. Identitas &amp; Tahap Identifikasi</h4>
            <div class="form-grid">
              <div class="form-field">
                <label>Topik Kontekstual</label>
                <input class="input" name="topikKontekstual" value="${esc(m.topikKontekstual)}">
              </div>
              <div class="form-field">
                <label>Jumlah Pertemuan</label>
                <input type="number" min="1" max="12" class="input" name="pertemuan" value="${m.pertemuan}">
              </div>
              <div class="form-field full">
                <label>Identifikasi Murid (Kesiapan, Minat &amp; Kebutuhan Belajar)</label>
                <textarea class="textarea" name="identifikasiMurid" style="min-height:84px;">${esc(m.identifikasiMurid)}</textarea>
              </div>
              <div class="form-field full">
                <label>Analisis Materi Pelajaran</label>
                <textarea class="textarea" name="analisisMateri" style="min-height:84px;">${esc(m.analisisMateri)}</textarea>
              </div>
              <div class="form-field full">
                <label>8 Dimensi Profil Lulusan (Pilih 2–4 yang paling relevan)</label>
                <div class="dpl-checkbox-grid">
                  ${dplList.map(d => `
                    <label class="dpl-checkbox-item">
                      <input type="checkbox" name="dpl" value="${d.id}" ${m.dpl.includes(d.id) ? "checked" : ""}>
                      <span><strong>${esc(d.kode)}:</strong> ${esc(d.full)}</span>
                    </label>
                  `).join("")}
                </div>
              </div>
            </div>
          </div>

          <div class="modul-editor-group">
            <h4>C. Desain Pembelajaran (4 Pilar Kerangka Pembelajaran Mendalam)</h4>
            <div class="form-grid">
              <div class="form-field full">
                <label>Capaian Pembelajaran (CP) Terkait</label>
                <textarea class="textarea" name="cpTeks" style="min-height:70px;">${esc(m.cpTeks)}</textarea>
              </div>
              <div class="form-field full">
                <label>Lintas Disiplin Ilmu</label>
                <input class="input" name="lintasDisiplin" value="${esc(m.lintasDisiplin)}">
              </div>
              <div class="form-field">
                <label>Praktik Pedagogis (Model / Metode)</label>
                <input class="input" name="praktikPedagogis" value="${esc(m.praktikPedagogis)}">
              </div>
              <div class="form-field">
                <label>Kemitraan Pembelajaran</label>
                <input class="input" name="kemitraan" value="${esc(m.kemitraan)}">
              </div>
              <div class="form-field full">
                <label>Lingkungan Pembelajaran</label>
                <textarea class="textarea" name="lingkunganBelajar" style="min-height:66px;">${esc(m.lingkunganBelajar)}</textarea>
              </div>
              <div class="form-field full">
                <label>Pemanfaatan Digital</label>
                <textarea class="textarea" name="pemanfaatanDigital" style="min-height:66px;">${esc(m.pemanfaatanDigital)}</textarea>
              </div>
            </div>
          </div>

          <div class="modul-editor-group">
            <h4>D. Pengalaman Belajar (Prinsip &amp; Langkah Pembelajaran)</h4>
            <div class="form-field full mb-12">
              <label>Prinsip Pembelajaran Mendalam</label>
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                ${prinsipList.map(p => `
                  <label class="dpl-checkbox-item" style="padding:7px 12px;">
                    <input type="checkbox" name="prinsip" value="${p.id}" ${(m.prinsipAktif || []).includes(p.id) ? "checked" : ""}>
                    <strong>${esc(p.nama)}</strong>
                  </label>
                `).join("")}
              </div>
            </div>
            <div class="form-grid">
              <div class="form-field full">
                <label>Pertanyaan Pemantik</label>
                <textarea class="textarea" name="pertanyaanPemantik" style="min-height:70px;">${esc(m.pertanyaanPemantik)}</textarea>
              </div>
              <div class="form-field full">
                <label>Kegiatan Awal (Pendahuluan)</label>
                <textarea class="textarea" name="kegiatanAwal" style="min-height:90px;">${esc(m.kegiatanAwal)}</textarea>
              </div>
              <div class="form-field full">
                <label>Tahap 1 — Memahami (Understanding)</label>
                <textarea class="textarea" name="langkahMemahami" style="min-height:105px;">${esc(m.langkahMemahami)}</textarea>
              </div>
              <div class="form-field full">
                <label>Tahap 2 — Mengaplikasi (Applying)</label>
                <textarea class="textarea" name="langkahMengaplikasi" style="min-height:105px;">${esc(m.langkahMengaplikasi)}</textarea>
              </div>
              <div class="form-field full">
                <label>Tahap 3 — Merefleksi (Reflecting)</label>
                <textarea class="textarea" name="langkahMerefleksi" style="min-height:95px;">${esc(m.langkahMerefleksi)}</textarea>
              </div>
              <div class="form-field full">
                <label>Kegiatan Penutup</label>
                <textarea class="textarea" name="kegiatanPenutup" style="min-height:80px;">${esc(m.kegiatanPenutup)}</textarea>
              </div>
            </div>
          </div>

          <div class="modul-editor-group">
            <h4>E. Asesmen &amp; F. Lampiran</h4>
            <div class="form-grid">
              <div class="form-field full">
                <label>Asesmen Awal (Diagnostik / Assessment for Learning)</label>
                <textarea class="textarea" name="asesmenAwal" style="min-height:66px;">${esc(m.asesmenAwal)}</textarea>
              </div>
              <div class="form-field full">
                <label>Asesmen Proses (Formatif / Assessment as Learning)</label>
                <textarea class="textarea" name="asesmenProses" style="min-height:66px;">${esc(m.asesmenProses)}</textarea>
              </div>
              <div class="form-field full">
                <label>Asesmen Akhir (Sumatif / Assessment of Learning)</label>
                <textarea class="textarea" name="asesmenAkhir" style="min-height:66px;">${esc(m.asesmenAkhir)}</textarea>
              </div>
              <div class="form-field full">
                <label>Pengayaan &amp; Remedial</label>
                <textarea class="textarea" name="pengayaanRemedial" style="min-height:76px;">${esc(m.pengayaanRemedial)}</textarea>
              </div>
              <div class="form-field full">
                <label>Ringkasan LKPD (Lembar Kerja Peserta Didik)</label>
                <textarea class="textarea" name="lkpdRingkas" style="min-height:110px;">${esc(m.lkpdRingkas)}</textarea>
              </div>
              <div class="form-field full">
                <label>Bahan Bacaan Guru &amp; Murid</label>
                <textarea class="textarea" name="bahanBacaan" style="min-height:76px;">${esc(m.bahanBacaan)}</textarea>
              </div>
              <div class="form-field full">
                <label>Refleksi Guru</label>
                <textarea class="textarea" name="refleksiGuru" style="min-height:76px;">${esc(m.refleksiGuru)}</textarea>
              </div>
            </div>
          </div>

          <div class="modul-editor-group">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
              <h4 style="margin:0;">G. Link Video Pembelajaran (YouTube / Vimeo / Google Drive)</h4>
              <button type="button" class="btn btn-sm btn-primary" id="btnAddModulVideo">+ Tambah Video</button>
            </div>
            <div style="font-size:12px;color:var(--ink-muted);margin-bottom:10px;">
              Link <strong>YouTube</strong> otomatis menampilkan pratinjau pemutar video di halaman modul &amp; ikut tercantum saat cetak PDF / ekspor PPT.
            </div>
            ${m.videos.length === 0 ? `<div style="font-size:12.2px;color:var(--ink-muted);padding:10px 12px;background:#FAF9F6;border:1px dashed var(--border-strong);border-radius:8px;">Belum ada video pembelajaran. Klik <strong>+ Tambah Video</strong> untuk menambahkan.</div>` : m.videos.map((v, idx) => `
              <div class="media-item-row" data-video-row="${idx}">
                <div class="media-item-head">
                  <strong style="font-size:12.5px;color:var(--primary-dark);">Video #${idx + 1}</strong>
                  <button type="button" class="btn btn-sm btn-danger" data-del-video="${idx}">Hapus</button>
                </div>
                <div class="form-grid">
                  <div class="form-field">
                    <label>Judul Video</label>
                    <input class="input" data-video-field="title" data-video-idx="${idx}" value="${esc(v.title || "")}" placeholder="cth: Video Ilustrasi Kasih Karunia Allah">
                  </div>
                  <div class="form-field">
                    <label>URL Link Video (https://...)</label>
                    <input type="url" class="input" data-video-field="url" data-video-idx="${idx}" value="${esc(v.url || "")}" placeholder="https://www.youtube.com/watch?v=...">
                  </div>
                  <div class="form-field full">
                    <label>Catatan / Menit Penting (Opsional)</label>
                    <input class="input" data-video-field="note" data-video-idx="${idx}" value="${esc(v.note || "")}" placeholder="cth: Putar menit 01:15–04:30 sebagai pemantik diskusi">
                  </div>
                </div>
              </div>
            `).join("")}
          </div>

          <div class="modul-editor-group">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
              <h4 style="margin:0;">H. PowerPoint Materi Ajar (Gambar &amp; Video per Bab)</h4>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" id="btnGenDefaultSlides">↻ Muat 6 Slide Otomatis</button>
                <button type="button" class="btn btn-sm btn-primary" id="btnAddModulSlide">+ Tambah Slide</button>
              </div>
            </div>
            <div class="form-grid mb-12">
              <div class="form-field">
                <label>Judul Presentasi Materi</label>
                <input class="input" name="pptTitle" value="${esc(m.pptTitle || "")}" placeholder="cth: Materi Ajar — ${esc(tp.bab)}">
              </div>
              <div class="form-field">
                <label>Link Presentasi Eksternal (Canva / Google Slides / GDrive)</label>
                <input type="url" class="input" name="pptLink" value="${esc(m.pptLink || "")}" placeholder="https://docs.google.com/presentation/... atau https://canva.com/...">
              </div>
              <div class="form-field full">
                <label>Catatan Presentasi (Opsional)</label>
                <input class="input" name="pptNotes" value="${esc(m.pptNotes || "")}" placeholder="cth: Gunakan kuis interaktif pada slide ke-4">
              </div>
            </div>
            <div style="font-size:12px;color:var(--ink-muted);margin-bottom:10px;">
              Susun poin slide di bawah ini (lengkap dengan gambar ilustrasi &amp; link video terkait), lalu klik <strong>Ekspor PPT (.pptx)</strong> untuk mengunduh file PowerPoint asli siap pakai! Gambar yang diunggah dikompres otomatis agar ringan di cloud.
            </div>
            ${m.pptSlides.length === 0 ? `<div style="font-size:12.2px;color:var(--ink-muted);padding:10px 12px;background:#FAF9F6;border:1px dashed var(--border-strong);border-radius:8px;">Belum ada slide materi kustom. Klik <strong>↻ Muat 6 Slide Otomatis</strong> atau <strong>+ Tambah Slide</strong> untuk mulai menyusun.</div>` : m.pptSlides.map((s, idx) => `
              <div class="media-item-row" data-slide-row="${idx}">
                <div class="media-item-head">
                  <strong style="font-size:12.5px;color:var(--primary-dark);">Slide #${idx + 1}</strong>
                  <button type="button" class="btn btn-sm btn-danger" data-del-slide="${idx}">Hapus Slide</button>
                </div>
                <div class="form-grid">
                  <div class="form-field full">
                    <label>Judul Slide</label>
                    <input class="input" data-slide-field="title" data-slide-idx="${idx}" value="${esc(s.title || "")}" placeholder="cth: Memahami Makna Kasih dalam Keluarga">
                  </div>
                  <div class="form-field full">
                    <label>Poin Materi Slide (1 baris = 1 poin bullet)</label>
                    <textarea class="textarea" data-slide-field="bullets" data-slide-idx="${idx}" style="min-height:80px;" placeholder="Tuliskan poin-poin inti materi per baris...">${esc(s.bullets || "")}</textarea>
                  </div>
                  <div class="form-field">
                    <label>URL Gambar Ilustrasi (atau Upload Ringan)</label>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <input type="text" class="input" style="flex:1;min-width:160px;" data-slide-field="imageUrl" data-slide-idx="${idx}" value="${esc(String(s.imageUrl || "").startsWith("data:") ? "" : (s.imageUrl || ""))}" placeholder="${String(s.imageUrl || "").startsWith("data:") ? "(Gambar terunggah tersimpan)" : "https://.../gambar.jpg"}">
                      <button type="button" class="btn btn-sm" data-upload-slide-img="${idx}">Upload Gambar</button>
                      ${s.imageUrl ? `<button type="button" class="btn btn-sm btn-danger" data-clear-slide-img="${idx}">Hapus</button>` : ""}
                    </div>
                    ${s.imageUrl && isSafeSlideImg(s.imageUrl) ? `<img class="media-img-preview" src="${esc(s.imageUrl)}" alt="Preview gambar slide ${idx + 1}" style="margin-top:6px;">` : ""}
                  </div>
                  <div class="form-field">
                    <label>Link Video Terkait Slide Ini (Opsional)</label>
                    <input type="url" class="input" data-slide-field="videoUrl" data-slide-idx="${idx}" value="${esc(s.videoUrl || "")}" placeholder="https://www.youtube.com/watch?v=...">
                  </div>
                </div>
              </div>
            `).join("")}
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;margin-bottom:24px;">
            <button type="button" class="btn" data-modul-tab="preview">Batal</button>
            <button type="submit" class="btn btn-primary">Simpan Perubahan Modul</button>
          </div>
        </form>
      `;
    }

    // Preview Official Document Mode
    return `
      ${topBar}
      ${renderPrintHeader(`PERENCANAAN PEMBELAJARAN MENDALAM (MODUL AJAR)`, `${id.mapel} • ${tp.bab} (TP ${tp.code})`)}

      <div class="modul-doc">
        <div class="modul-doc-banner">
          <div class="modul-doc-eyebrow">Perencanaan Pembelajaran Mendalam (Deep Learning) • Kemendikdasmen</div>
          <h2>${esc(tp.bab)}</h2>
          <p><strong>${esc(id.mapel)}</strong> • Kelas ${GRADE_ROMAN[tp.grade]} / Fase D • Semester ${tp.semester} • ${tp.jp} JP (${m.pertemuan} Pertemuan × ${(Number(id.alokasiMinggu) || 2) * 40} menit)</p>
        </div>

        <div class="modul-section">
          <h3 class="modul-section-title">A. Identitas Modul</h3>
          <table class="modul-kv-table">
            <tr><th>Satuan Pendidikan</th><td>${esc(id.sekolah)} ${id.npsn ? `(NPSN: ${esc(id.npsn)})` : ""}</td></tr>
            <tr><th>Nama Penyusun</th><td>${esc(id.namaGuru)} ${id.nipGuru ? `• NIP. ${esc(id.nipGuru)}` : ""}</td></tr>
            <tr><th>Mata Pelajaran / Elemen</th><td>${esc(id.mapel)} • <strong>${esc(el.nama)}</strong> (${esc(tp.subelemen)})</td></tr>
            <tr><th>Fase / Kelas / Semester</th><td>Fase D / Kelas ${GRADE_ROMAN[tp.grade]} (${tp.grade}) / Semester ${tp.semester} (${tp.semester === 1 ? "Ganjil" : "Genap"})</td></tr>
            <tr><th>Tahun Ajaran</th><td>${esc(id.tahunAjaran)}</td></tr>
            <tr><th>Alokasi Waktu</th><td>${tp.jp} JP (${m.durasiMenit} menit) • ${m.pertemuan} Pertemuan</td></tr>
            <tr><th>Referensi Ayat Alkitab</th><td><strong>${esc(tp.ayat || "-")}</strong></td></tr>
          </table>
        </div>

        <div class="modul-section">
          <h3 class="modul-section-title">B. Tahap Identifikasi</h3>
          <table class="modul-kv-table">
            <tr><th>Identifikasi Murid</th><td><div class="modul-pre">${esc(m.identifikasiMurid)}</div></td></tr>
            <tr><th>Analisis Materi Pelajaran</th><td><div class="modul-pre">${esc(m.analisisMateri)}</div></td></tr>
            <tr>
              <th>8 Dimensi Profil Lulusan (DPL)</th>
              <td>
                <div style="font-size:11.8px;color:var(--ink-muted);margin-bottom:4px;">Dimensi yang dipilih sesuai fokus pembelajaran (${m.dpl.length} dimensi):</div>
                <div class="dpl-grid">
                  ${dplList.map(d => {
                    const checked = m.dpl.includes(d.id);
                    return `
                      <div class="dpl-pill ${checked ? "checked" : ""}">
                        <span class="dpl-check-mark">${checked ? "☑" : "☐"}</span>
                        <span><strong>${esc(d.kode)}</strong><br>${esc(d.nama)}</span>
                      </div>
                    `;
                  }).join("")}
                </div>
              </td>
            </tr>
          </table>
        </div>

        <div class="modul-section">
          <h3 class="modul-section-title">C. Desain Pembelajaran</h3>
          <table class="modul-kv-table">
            <tr><th>Capaian Pembelajaran (CP)</th><td>${esc(m.cpTeks)}</td></tr>
            <tr><th>Lintas Disiplin Ilmu</th><td>${esc(m.lintasDisiplin)}</td></tr>
            <tr><th>Tujuan Pembelajaran (TP)</th><td><strong>[${esc(tp.code)}]</strong> ${esc(tp.tp)}<br><span style="font-size:12px;color:var(--ink-muted);"><strong>Indikator:</strong> ${esc(tp.indikator)}</span></td></tr>
            <tr><th>Topik Kontekstual</th><td>${esc(m.topikKontekstual)}</td></tr>
            <tr><th>Praktik Pedagogis</th><td>${esc(m.praktikPedagogis)}</td></tr>
            <tr><th>Kemitraan Pembelajaran</th><td>${esc(m.kemitraan)}</td></tr>
            <tr><th>Lingkungan Pembelajaran</th><td><div class="modul-pre">${esc(m.lingkunganBelajar)}</div></td></tr>
            <tr><th>Pemanfaatan Digital</th><td><div class="modul-pre">${esc(m.pemanfaatanDigital)}</div></td></tr>
          </table>
        </div>

        <div class="modul-section">
          <h3 class="modul-section-title">D. Pengalaman Belajar (Langkah-Langkah Pembelajaran)</h3>
          <div class="prinsip-row">
            <span style="font-size:12.5px;font-weight:700;color:var(--primary-dark);align-self:center;margin-right:4px;">Prinsip Pembelajaran:</span>
            ${prinsipList.map(p => {
              const active = (m.prinsipAktif || []).includes(p.id);
              return `<span class="prinsip-badge ${active ? "" : "inactive"}">${active ? "✓" : "○"} ${esc(p.nama)}</span>`;
            }).join("")}
          </div>

          <div class="phase-box">
            <div class="phase-box-head"><strong>Pertanyaan Pemantik</strong></div>
            <pre>${esc(m.pertanyaanPemantik)}</pre>
          </div>
          <div class="phase-box">
            <div class="phase-box-head"><strong>Kegiatan Awal (Pendahuluan)</strong></div>
            <pre>${esc(m.kegiatanAwal)}</pre>
          </div>
          <div class="phase-box phase-memahami">
            <div class="phase-box-head"><strong>1. Memahami (Understanding)</strong><span class="badge badge-el-1" style="font-size:10.5px;">Berkesadaran &amp; Bermakna</span></div>
            <pre>${esc(m.langkahMemahami)}</pre>
          </div>
          <div class="phase-box phase-mengaplikasi">
            <div class="phase-box-head"><strong>2. Mengaplikasi (Applying)</strong><span class="badge badge-ok" style="font-size:10.5px;">Bermakna &amp; Menggembirakan</span></div>
            <pre>${esc(m.langkahMengaplikasi)}</pre>
          </div>
          <div class="phase-box phase-merefleksi">
            <div class="phase-box-head"><strong>3. Merefleksi (Reflecting)</strong><span class="badge badge-gold" style="font-size:10.5px;">Berkesadaran &amp; Bermakna</span></div>
            <pre>${esc(m.langkahMerefleksi)}</pre>
          </div>
          <div class="phase-box">
            <div class="phase-box-head"><strong>Kegiatan Penutup</strong></div>
            <pre>${esc(m.kegiatanPenutup)}</pre>
          </div>
        </div>

        <div class="modul-section">
          <h3 class="modul-section-title">E. Asesmen Pembelajaran</h3>
          <table class="modul-kv-table">
            <tr><th>Asesmen Awal<br><span style="font-weight:500;font-size:11.5px;">(Assessment for Learning)</span></th><td><div class="modul-pre">${esc(m.asesmenAwal)}</div></td></tr>
            <tr><th>Asesmen Proses<br><span style="font-weight:500;font-size:11.5px;">(Assessment as Learning)</span></th><td><div class="modul-pre">${esc(m.asesmenProses)}</div></td></tr>
            <tr><th>Asesmen Akhir<br><span style="font-weight:500;font-size:11.5px;">(Assessment of Learning)</span></th><td><div class="modul-pre">${esc(m.asesmenAkhir)}</div></td></tr>
            <tr><th>Pengayaan &amp; Remedial</th><td><div class="modul-pre">${esc(m.pengayaanRemedial)}</div></td></tr>
          </table>
        </div>

        <div class="modul-section">
          <h3 class="modul-section-title">F. Lampiran</h3>
          <table class="modul-kv-table" style="margin-bottom:12px;">
            <tr><th>Lembar Kerja Peserta Didik (LKPD)</th><td><div class="modul-pre">${esc(m.lkpdRingkas)}</div></td></tr>
            <tr><th>Bahan Bacaan Guru &amp; Murid</th><td><div class="modul-pre">${esc(m.bahanBacaan)}</div></td></tr>
            <tr><th>Refleksi Guru</th><td><div class="modul-pre">${esc(m.refleksiGuru)}</div></td></tr>
          </table>

          <div style="font-weight:700;font-size:12.5px;color:var(--primary-dark);margin-bottom:6px;">Rubrik Penilaian KKTP (Tersinkronisasi Otomatis dari Menu KKTP — TP ${esc(tp.code)})</div>
          <table class="data-table">
            <thead>
              <tr>
                <th>Baru Berkembang</th>
                <th>Layak</th>
                <th>Cakap (Tuntas)</th>
                <th>Mahir</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="kktp-level-1" style="font-size:12px;">${esc(k.rubrik.baru)}</td>
                <td class="kktp-level-2" style="font-size:12px;">${esc(k.rubrik.layak)}</td>
                <td class="kktp-level-3" style="font-size:12px;">${esc(k.rubrik.cakap)}</td>
                <td class="kktp-level-4" style="font-size:12px;">${esc(k.rubrik.mahir)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="modul-section">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
            <h3 class="modul-section-title" style="margin:0;border:none;padding:0;">G. Video Pembelajaran</h3>
            <button type="button" class="btn btn-sm pengawas-hide no-print" data-modul-tab="edit">+ Kelola Video</button>
          </div>
          ${m.videos.length === 0
            ? `<div style="font-size:12.5px;color:var(--ink-muted);padding:12px 14px;background:#FAF9F6;border:1px dashed var(--border-strong);border-radius:9px;">Belum ada link video pembelajaran untuk bab ini. ${isPengawas() ? "" : 'Klik <strong>+ Kelola Video</strong> untuk menambahkan link YouTube / Vimeo / Google Drive.'}</div>`
            : `<div class="modul-video-grid">${m.videos.map((v, idx) => {
                const safeV = isSafeHttpUrl(v.url) ? String(v.url).trim() : "";
                const ytId = safeV ? getYouTubeEmbedId(safeV) : "";
                return `
                  <div class="modul-video-card">
                    ${ytId ? `
                      <div class="modul-video-frame no-print">
                        <iframe src="https://www.youtube-nocookie.com/embed/${esc(ytId)}" title="${esc(v.title || `Video ${idx + 1}`)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
                      </div>
                    ` : ""}
                    <div class="modul-video-body">
                      <div class="modul-video-title">${idx + 1}. ${esc(v.title || "Video Pembelajaran")}</div>
                      ${v.note ? `<div class="modul-video-note">${esc(v.note)}</div>` : ""}
                      ${safeV ? `<a href="${esc(safeV)}" target="_blank" rel="noopener noreferrer" style="font-size:11.8px;color:var(--primary);word-break:break-all;font-weight:600;">${ytId ? "Tonton di YouTube ↗" : esc(safeV)}</a>` : `<span style="font-size:11.5px;color:var(--rose);">URL tidak valid</span>`}
                    </div>
                  </div>
                `;
              }).join("")}</div>`
          }
        </div>

        <div class="modul-section" style="margin-bottom:0;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
            <h3 class="modul-section-title" style="margin:0;border:none;padding:0;">H. PowerPoint Materi Ajar (Gambar &amp; Video per Bab)</h3>
            <div style="display:flex;gap:6px;flex-wrap:wrap;" class="pengawas-hide no-print">
              <button type="button" class="btn btn-sm" data-modul-tab="edit">Kelola Slide &amp; Link PPT</button>
              <button type="button" class="btn btn-sm btn-sage" id="btnPptxModulInline">Unduh .pptx</button>
            </div>
          </div>
          ${(m.pptLink && isSafeHttpUrl(m.pptLink)) || m.pptNotes ? `
            <div class="modul-ppt-banner">
              <div>
                <div style="font-weight:700;font-size:13.2px;color:var(--primary-dark);">${esc(m.pptTitle || `Materi Ajar — ${tp.bab}`)}</div>
                ${m.pptNotes ? `<div style="font-size:12px;color:var(--ink-secondary);margin-top:2px;">${esc(m.pptNotes)}</div>` : ""}
              </div>
              ${m.pptLink && isSafeHttpUrl(m.pptLink) ? `<a class="btn btn-sm btn-primary no-print" href="${esc(m.pptLink)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Buka Presentasi (Slides / Canva) ↗</a><div class="print-only" style="font-size:10.5px;">Link PPT: ${esc(m.pptLink)}</div>` : ""}
            </div>
          ` : ""}
          ${m.pptSlides.length === 0
            ? `<div style="font-size:12.5px;color:var(--ink-muted);padding:12px 14px;background:#FAF9F6;border:1px dashed var(--border-strong);border-radius:9px;">Belum ada slide materi kustom untuk bab ini. ${isPengawas() ? "" : 'Saat Anda menekan <strong>Ekspor PPT (.pptx)</strong>, sistem otomatis menyusun 6+ slide rapi dari isi Modul Ajar &amp; video terkait.'}</div>`
            : `<div class="modul-slide-grid">${m.pptSlides.map((s, idx) => {
                const sv = isSafeHttpUrl(s.videoUrl) ? String(s.videoUrl).trim() : "";
                const si = isSafeSlideImg(s.imageUrl) ? String(s.imageUrl).trim() : "";
                return `
                  <div class="modul-slide-card">
                    <div class="modul-slide-card-head">
                      <span>${esc(s.title || `Slide ${idx + 1}`)}</span>
                      <span class="modul-slide-num">#${idx + 1}</span>
                    </div>
                    <div class="modul-slide-card-body">
                      ${si ? `<img class="modul-slide-img" src="${esc(si)}" alt="Ilustrasi ${esc(s.title || `Slide ${idx + 1}`)}">` : ""}
                      <div class="modul-pre" style="font-size:11.8px;">${esc(s.bullets || "-")}</div>
                      ${sv ? `<a href="${esc(sv)}" target="_blank" rel="noopener noreferrer" style="font-size:11.3px;color:var(--primary);font-weight:600;margin-top:auto;">▶ Video terkait ↗</a>` : ""}
                    </div>
                  </div>
                `;
              }).join("")}</div>`
          }
        </div>
      </div>

      ${renderPrintSignature()}
    `;
  }

  // ==================== VIEW 9: KELOLA PENGGUNA (MASTER ADMIN & KETUA MGMP) ====================
  function viewUsers() {
    const supaOn = isSupaActive();
    const allUsers = getAllUsersList();
    const users = isAdmin()
      ? allUsers
      : allUsers.filter(u => u.mgmpId === currentSession.mgmpId && (u.role === "user" || u.role === "pengawas" || u.id === currentSession.userId));

    const total = users.length;
    const adminCount = users.filter(u => u.role === "admin").length;
    const mgmpCount = users.filter(u => u.role === "mgmp").length;
    const userCount = users.filter(u => u.role === "user").length;
    const pengawasCount = users.filter(u => u.role === "pengawas").length;
    const activeCount = users.filter(u => u.aktif).length;

    const rows = users.map(u => {
      const isSelf = currentSession && currentSession.userId === u.id;
      const roleBadgeCls = u.role === "admin" ? "badge-gold" : u.role === "mgmp" ? "badge-mgmp" : u.role === "pengawas" ? "badge-pengawas" : "badge-el-1";
      const roleLabel = (window.SIAP_AUTH && window.SIAP_AUTH.ROLE_LABELS[u.role]) || "User (Guru)";
      const pwdStatusHtml = u.mustChangePassword
        ? `<span class="badge badge-warn">Wajib diganti</span>`
        : u.passwordUpdatedAt
          ? `<span class="badge badge-ok" style="font-size:10.5px;">Diubah ${esc(u.passwordUpdatedAt)}</span>`
          : `<span style="font-size:11.5px;color:var(--ink-muted);">Sandi awal</span>`;
      const resetReqHtml = (!u.mustChangePassword && u.resetRequestedAt)
        ? `<div class="cell-sub" style="color:var(--amber);font-weight:600;margin-top:3px;">Minta reset ${esc(u.resetRequestedAt)}</div>`
        : "";
      return `
        <tr>
          <td>
            <div class="user-row-wrap">
              <div class="table-avatar">${renderAvatarInner(u.foto, u.nama)}</div>
              <div>
                <div class="cell-title">${esc(u.nama)} ${isSelf ? '<span class="badge badge-gold" style="margin-left:4px;">Anda</span>' : ''}</div>
                <div class="cell-sub">${esc(u.email || "-")}</div>
              </div>
            </div>
          </td>
          <td><span class="badge-code">${esc(u.username)}</span></td>
          <td class="center">
            <span class="badge ${roleBadgeCls}">${esc(roleLabel)}</span>
          </td>
          <td>
            <div>${esc(u.sekolah || "-")}</div>
            <div class="cell-sub">${u.mgmpId === "all" ? '<span class="badge badge-gold" style="font-size:10px;padding:1px 6px;">Semua Wilayah (Global)</span>' : esc(u.mgmpNama || "-")}</div>
          </td>
          <td class="center">
            <button class="kktp-check ${u.aktif ? "memadai" : "belum"}" data-toggle-user="${u.id}" title="Klik untuk aktif/nonaktifkan akun">
              ${u.aktif ? "✓ Aktif" : "✗ Nonaktif"}
            </button>
          </td>
          <td class="center">${pwdStatusHtml}${resetReqHtml}</td>
          <td class="center" style="font-size:12px;color:var(--ink-muted);">${esc(u.createdAt || "-")}</td>
          <td class="actions-col">
            <div class="actions-group">
              <button class="btn btn-sm btn-icon" title="${supaOn ? "Kirim Email Reset Kata Sandi" : "Reset Sandi Sementara"}" data-reset-pwd="${u.id}" ${!supaOn && isSelf ? "disabled" : ""}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
              </button>
              <button class="btn btn-sm btn-icon" title="Edit Pengguna" data-edit-user="${u.id}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="btn btn-sm btn-icon btn-danger" title="${supaOn ? (isAdmin() ? "Hapus Permanen Akun" : "Nonaktifkan Akun") : "Hapus Akun"}" data-del-user="${u.id}" ${isSelf ? "disabled" : ""}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="callout callout-navy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        <div>
          <strong>${isAdmin() ? "Panel Master Admin — Manajemen Global SIAP-PAK-SMP" : `Panel Ketua MGMP PAK SMP — ${esc(currentSession.mgmpNama || "Admin Lokal")}`}.</strong>
          ${isAdmin()
            ? "Mengelola seluruh akun Master Admin, Ketua MGMP PAK SMP, Guru PAK, dan Pengawas."
            : "Sebagai Admin Lokal, Anda dapat menambahkan dan mengelola akun Guru PAK serta Pengawas khusus di wilayah MGMP Anda."
          }
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div><div class="kpi-label">Total Akun</div><div class="kpi-value">${total}</div><div class="kpi-meta">${activeCount} akun aktif</div></div>
          <div class="kpi-icon" style="background:var(--primary-soft);color:var(--primary);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg></div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Guru PAK (User)</div><div class="kpi-value">${userCount}</div><div class="kpi-meta">Ruang kerja pribadi</div></div>
          <div class="kpi-icon" style="background:var(--el-1-bg);color:var(--el-1);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Pengawas</div><div class="kpi-value">${pengawasCount}</div><div class="kpi-meta">Read-only per Unit/Guru</div></div>
          <div class="kpi-icon" style="background:var(--sage-soft);color:var(--sage);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">${isAdmin() ? "MGMP / Admin" : "Status Aktif"}</div><div class="kpi-value">${isAdmin() ? `${mgmpCount} / ${adminCount}` : activeCount}</div><div class="kpi-meta">${isAdmin() ? "Admin Lokal & Pusat" : `${total - activeCount} nonaktif`}</div></div>
          <div class="kpi-icon" style="background:var(--gold-soft);color:var(--gold);"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></div>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          ${supaOn
            ? `<span class="badge badge-ok" style="padding:6px 10px;">Supabase Auth Aktif</span>`
            : (isAdmin() ? `<button class="btn btn-sm" id="btnResetUsersDemo">Reset Akun Demo</button>` : "")}
        </div>
        <button class="btn btn-primary" id="btnAddUser">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          ${isAdmin() ? "Tambah Pengguna / Pengawas" : "Tambah Guru / Pengawas"}
        </button>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${isAdmin() ? "Daftar Akun Pengguna SIAP-PAK-SMP" : `Anggota ${esc(currentSession.mgmpNama || "MGMP PAK SMP")}`}</h3>
            <div class="card-subtitle">${isAdmin() ? "Master Admin, Ketua MGMP PAK SMP, Guru PAK, dan Pengawas" : "Guru & Pengawas binaan dalam wilayah MGMP Anda"}</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Nama &amp; Email</th>
                <th style="width:120px;">Username</th>
                <th class="center" style="width:145px;">Peran</th>
                <th>Unit Tugas &amp; MGMP</th>
                <th class="center" style="width:115px;">Status</th>
                <th class="center" style="width:138px;">Status Sandi</th>
                <th class="center" style="width:105px;">Dibuat</th>
                <th class="actions-col">Aksi</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function openUserModal(existingUser) {
    const isEdit = !!existingUser;
    const defaultMgmpNama = isMgmp()
      ? (currentSession.mgmpNama || window.SIAP_AUTH.DEFAULT_MGMP_NAME)
      : window.SIAP_AUTH.DEFAULT_MGMP_NAME;
    const u = existingUser || {
      username: "", nama: "", email: "", role: "user",
      sekolah: state.identity.sekolah || "",
      mgmpNama: defaultMgmpNama,
      aktif: true
    };
    const roleOptionsHtml = isAdmin()
      ? `
          <option value="user" ${u.role === "user" ? "selected" : ""}>User (Guru PAK-BP)</option>
          <option value="mgmp" ${u.role === "mgmp" ? "selected" : ""}>Ketua MGMP PAK SMP (Admin Lokal)</option>
          <option value="pengawas" ${u.role === "pengawas" ? "selected" : ""}>Pengawas (Baca Saja)</option>
          <option value="admin" ${u.role === "admin" ? "selected" : ""}>Master Admin</option>
        `
      : `
          <option value="user" ${u.role === "user" ? "selected" : ""}>User (Guru PAK-BP)</option>
          <option value="pengawas" ${u.role === "pengawas" ? "selected" : ""}>Pengawas (Baca Saja)</option>
          ${isEdit && u.role === "mgmp" ? `<option value="mgmp" selected>Ketua MGMP PAK SMP</option>` : ""}
        `;

    openModal(
      isEdit ? `Edit Pengguna — ${u.username}` : (isAdmin() ? "Tambah Pengguna Baru" : "Tambah Guru / Pengawas MGMP"),
      `
        <form id="userForm" class="form-grid">
          <div class="form-field">
            <label>Username *</label>
            <input class="input" name="username" required value="${esc(u.username)}" placeholder="cth: budi.pak">
          </div>
          <div class="form-field">
            <label>Peran Akun *</label>
            <select class="select" name="role">
              ${roleOptionsHtml}
            </select>
          </div>
          <div class="form-field full">
            <label>Nama Lengkap *</label>
            <input class="input" name="nama" required value="${esc(u.nama)}" placeholder="cth: Budi Santoso, S.Th.">
          </div>
          <div class="form-field">
            <label>Email ${isSupaActive() && !isEdit ? "*" : ""}</label>
            <input type="email" class="input" name="email" ${isSupaActive() && !isEdit ? "required" : ""} ${isSupaActive() && isEdit ? "readonly" : ""} value="${esc(u.email)}" placeholder="nama@sekolah.sch.id">
          </div>
          <div class="form-field">
            <label>Unit Tugas (Sekolah / Instansi)</label>
            <input class="input" name="sekolah" value="${esc(u.sekolah)}" placeholder="cth: SMP Negeri 1 Kapuas">
          </div>
          <div class="form-field full">
            <label>Wilayah / MGMP PAK SMP</label>
            <input class="input" name="mgmpNama" id="userMgmpNamaInput" value="${esc(u.mgmpId === "all" ? defaultMgmpNama : (u.mgmpNama || defaultMgmpNama))}" ${isMgmp() ? "readonly" : ""} placeholder="cth: MGMP PAK SMP Kab. Kapuas">
            ${isAdmin() ? `
              <label id="pengawasGlobalWrap" style="display:${u.role === "pengawas" ? "inline-flex" : "none"};align-items:center;gap:7px;margin-top:6px;font-size:12px;color:var(--primary-dark);cursor:pointer;">
                <input type="checkbox" name="pengawasGlobal" ${u.mgmpId === "all" ? "checked" : ""}>
                <span><strong>Pengawas Global</strong> — baca seluruh guru di semua sekolah &amp; semua wilayah MGMP (Read-Only)</span>
              </label>
            ` : ""}
          </div>
          ${(isSupaActive() && isEdit) ? "" : `
          <div class="form-field full">
            <label>${isEdit ? "Kata Sandi Baru (Kosongkan jika tidak diubah)" : "Kata Sandi Awal *"}</label>
            <input type="password" class="input" name="password" ${isEdit ? "" : "required"} ${isSupaActive() ? 'minlength="8"' : 'minlength="4"'} placeholder="${isEdit ? "Biarkan kosong untuk tetap pakai sandi lama" : (isSupaActive() ? "Min. 8 karakter (A-Z, a-z, 0-9)" : "Minimal 4 karakter")}">
          </div>
          `}
        </form>
      `,
      `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave">${isEdit ? "Simpan Perubahan" : "Buat Akun"}</button>
      `
    );
    const roleSelEl = document.querySelector('#userForm select[name="role"]');
    const globalWrapEl = document.getElementById("pengawasGlobalWrap");
    if (roleSelEl && globalWrapEl) {
      roleSelEl.onchange = () => {
        globalWrapEl.style.display = roleSelEl.value === "pengawas" ? "inline-flex" : "none";
      };
    }
    document.getElementById("modalCancel").onclick = closeModal;
    document.getElementById("modalSave").onclick = async () => {
      const form = document.getElementById("userForm");
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const selectedRole = fd.get("role");
      const safeRole = isAdmin()
        ? selectedRole
        : (isEdit && u.id === currentSession.userId && u.role === "mgmp" ? "mgmp" : (selectedRole === "pengawas" ? "pengawas" : "user"));
      const isGlobalPengawas = isAdmin() && safeRole === "pengawas" && fd.get("pengawasGlobal") === "on";
      const payload = {
        username: fd.get("username"),
        nama: fd.get("nama"),
        email: fd.get("email"),
        role: safeRole,
        sekolah: fd.get("sekolah"),
        globalScope: isGlobalPengawas,
        mgmpNama: isMgmp() ? currentSession.mgmpNama : (isGlobalPengawas ? "Semua Wilayah MGMP" : fd.get("mgmpNama")),
        mgmpId: isMgmp() ? currentSession.mgmpId : (isGlobalPengawas ? "all" : undefined),
        password: fd.get("password")
      };
      const saveBtn = document.getElementById("modalSave");
      if (isSupaActive() && saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "Menyimpan..."; }
      const res = isSupaActive()
        ? (isEdit ? await window.SIAP_SUPA.updateProfile(u.id, payload) : await window.SIAP_SUPA.createUserAccount(payload))
        : (isEdit ? window.SIAP_AUTH.updateUser(u.id, payload) : window.SIAP_AUTH.addUser(payload));
      if (isSupaActive() && saveBtn) { saveBtn.disabled = false; saveBtn.textContent = isEdit ? "Simpan Perubahan" : "Buat Akun"; }
      if (!res.ok) {
        alert(res.message);
        return;
      }
      if (isEdit && currentSession && currentSession.userId === u.id) {
        currentSession = getActiveSessionObj();
      }
      showToast(res.message || (isEdit ? `Akun "${(res.user && res.user.username) || u.username}" diperbarui.` : `Akun "${res.user.username}" berhasil dibuat.`));
      closeModal();
      renderCurrentPage();
    };
  }

  async function openResetPasswordModal(u) {
    if (!u) return;
    if (isSupaActive()) {
      if (!u.email) {
        alert("Akun ini belum memiliki alamat email.");
        return;
      }
      if (!confirm(`Kirim email tautan atur ulang kata sandi resmi ke "${u.email}" (${u.nama})?`)) {
        return;
      }
      const res = await window.SIAP_SUPA.sendAdminResetLink(u.id);
      if (!res.ok) {
        alert(res.message);
        return;
      }
      showToast(res.message || `Email reset kata sandi dikirim ke ${u.email}.`);
      renderCurrentPage();
      return;
    }
    if (!confirm(`Reset kata sandi akun "${u.username}" (${u.nama})?\n\nKata sandi lama tidak lagi berlaku dan pengguna wajib mengganti kata sandi sementara saat login berikutnya.`)) {
      return;
    }
    const res = window.SIAP_AUTH.resetUserPassword(u.id);
    if (!res.ok) {
      alert(res.message);
      return;
    }
    renderCurrentPage();
    openModal(
      `Sandi Sementara — ${u.username}`,
      `
        <div class="callout" style="margin-bottom:14px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <div>
            <strong>Hanya ditampilkan satu kali!</strong> Kata sandi ini tidak disimpan dalam bentuk teks biasa. Salin dan serahkan langsung kepada <strong>${esc(u.nama)}</strong>. Saat login berikutnya, pengguna wajib menggantinya dengan kata sandi baru.
          </div>
        </div>
        <div class="temp-pwd-box">
          <div class="temp-pwd-label">Kata Sandi Sementara untuk <code>${esc(u.username)}</code></div>
          <div class="temp-pwd-value" id="tempPwdValue">${esc(res.tempPassword)}</div>
          <button type="button" class="btn btn-sm btn-primary" id="btnCopyTempPwd">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            <span>Salin Sandi</span>
          </button>
        </div>
      `,
      `<button class="btn btn-primary" id="modalSave">Selesai</button>`
    );
    const copyBtn = document.getElementById("btnCopyTempPwd");
    if (copyBtn) {
      copyBtn.onclick = () => {
        const text = res.tempPassword;
        const done = () => {
          copyBtn.querySelector("span").textContent = "Tersalin!";
          showToast("Sandi sementara disalin ke clipboard.");
          setTimeout(() => {
            const sp = copyBtn.querySelector("span");
            if (sp) sp.textContent = "Salin Sandi";
          }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(() => {
            fallbackCopyText(text);
            done();
          });
        } else {
          fallbackCopyText(text);
          done();
        }
      };
    }
    document.getElementById("modalSave").onclick = closeModal;
  }

  function fallbackCopyText(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    ta.remove();
  }

  function openChangeOwnPasswordModal(force = false, onComplete = null) {
    if (!currentSession) return;
    modalLocked = !!force;
    openModal(
      force ? "Wajib Ganti Kata Sandi Sementara" : "Ganti Kata Sandi Saya",
      `
        ${force ? `
          <div class="callout callout-navy" style="margin-bottom:14px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <div>
              Akun <strong>${esc(currentSession.username)}</strong> baru saja direset oleh Admin/Ketua MGMP. Wajib ganti kata sandi sementara sebelum melanjutkan.
            </div>
          </div>
        ` : ""}
        <div id="chgPwdError" class="login-error" style="display:none;margin-bottom:12px;"></div>
        <form id="chgPwdForm" class="form-grid">
          <div class="form-field full">
            <label>${force ? "Kata Sandi Sementara (Saat Ini) *" : "Kata Sandi Lama *"}</label>
            <input type="password" class="input" id="chgOldPwd" required autocomplete="current-password" placeholder="Masukkan kata sandi saat ini">
          </div>
          <div class="form-field">
            <label>Kata Sandi Baru *</label>
            <input type="password" class="input" id="chgNewPwd" required minlength="${isSupaActive() ? 8 : 4}" autocomplete="new-password" placeholder="${isSupaActive() ? "Min. 8 karakter (A-Z, a-z, 0-9)" : "Minimal 4 karakter"}">
          </div>
          <div class="form-field">
            <label>Konfirmasi Sandi Baru *</label>
            <input type="password" class="input" id="chgConfirmPwd" required minlength="${isSupaActive() ? 8 : 4}" autocomplete="new-password" placeholder="Ulangi kata sandi baru">
          </div>
        </form>
      `,
      force
        ? `
          <button class="btn" id="chgPwdLogout">Keluar</button>
          <button class="btn btn-primary" id="chgPwdSave">Simpan Sandi Baru</button>
        `
        : `
          <button class="btn" id="modalCancel">Batal</button>
          <button class="btn btn-primary" id="chgPwdSave">Simpan Sandi Baru</button>
        `
    );
    const closeBtn = document.getElementById("modalCloseBtn");
    if (closeBtn) closeBtn.style.visibility = modalLocked ? "hidden" : "";

    const cancelBtn = document.getElementById("modalCancel");
    if (cancelBtn) cancelBtn.onclick = () => closeModal();

    const logoutForcedBtn = document.getElementById("chgPwdLogout");
    if (logoutForcedBtn) {
      logoutForcedBtn.onclick = async () => {
        if (isSupaActive()) await window.SIAP_SUPA.logout();
        else window.SIAP_AUTH.logout();
        currentSession = null;
        ui.page = "dashboard";
        closeModal(true);
        showLoginScreen();
        showToast("Anda telah keluar dari SIAP-PAK-SMP.");
      };
    }

    const doSubmit = async () => {
      const form = document.getElementById("chgPwdForm");
      if (!form || !form.reportValidity()) return;
      const oldPwd = document.getElementById("chgOldPwd").value;
      const newPwd = document.getElementById("chgNewPwd").value;
      const confirmPwd = document.getElementById("chgConfirmPwd").value;
      const errEl = document.getElementById("chgPwdError");
      const res = isSupaActive()
        ? await window.SIAP_SUPA.changeOwnPassword(oldPwd, newPwd, confirmPwd)
        : window.SIAP_AUTH.changeOwnPassword(currentSession.userId, oldPwd, newPwd, confirmPwd);
      if (!res.ok) {
        if (errEl) {
          errEl.textContent = res.message;
          errEl.style.display = "block";
        } else {
          alert(res.message);
        }
        return;
      }
      modalLocked = false;
      currentSession = getActiveSessionObj();
      closeModal(true);
      showToast("Kata sandi Anda berhasil diperbarui.");
      if (typeof onComplete === "function") {
        onComplete();
      } else if (ui.page === "users") {
        renderCurrentPage();
      }
    };

    const formEl = document.getElementById("chgPwdForm");
    if (formEl) {
      formEl.addEventListener("submit", (e) => {
        e.preventDefault();
        doSubmit();
      });
    }
    document.getElementById("chgPwdSave").onclick = doSubmit;
    setTimeout(() => {
      const oldInput = document.getElementById("chgOldPwd");
      if (oldInput) oldInput.focus();
    }, 60);
  }

  function openSupabaseRecoveryModal() {
    modalLocked = true;
    openModal(
      "Atur Ulang Kata Sandi (Link Email Terverifikasi)",
      `
        <div class="callout callout-navy" style="margin-bottom:14px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <div>
            Tautan pemulihan dari email Anda telah diverifikasi oleh <strong>Supabase Auth</strong>. Buat kata sandi baru minimal <strong>8 karakter</strong> (kombinasi huruf besar, huruf kecil, angka) — otomatis diperiksa terhadap daftar sandi bocor (HaveIBeenPwned k-Anonymity).
          </div>
        </div>
        <div id="recPwdError" class="login-error" style="display:none;margin-bottom:12px;"></div>
        <form id="recPwdForm" class="form-grid">
          <div class="form-field full">
            <label>Kata Sandi Baru *</label>
            <input type="password" class="input" id="recNewPwd" required minlength="8" autocomplete="new-password" placeholder="Min. 8 karakter (A-Z, a-z, 0-9)">
          </div>
          <div class="form-field full">
            <label>Konfirmasi Kata Sandi Baru *</label>
            <input type="password" class="input" id="recConfirmPwd" required minlength="8" autocomplete="new-password" placeholder="Ulangi kata sandi baru">
          </div>
        </form>
      `,
      `<button class="btn btn-primary" id="recPwdSave">Simpan Kata Sandi Baru</button>`
    );
    const closeBtn = document.getElementById("modalCloseBtn");
    if (closeBtn) closeBtn.style.visibility = "hidden";

    const submitRec = async () => {
      const form = document.getElementById("recPwdForm");
      if (!form || !form.reportValidity()) return;
      const np = document.getElementById("recNewPwd").value;
      const cp = document.getElementById("recConfirmPwd").value;
      const errEl = document.getElementById("recPwdError");
      const res = await window.SIAP_SUPA.completePasswordRecovery(np, cp);
      if (!res.ok) {
        if (errEl) {
          errEl.textContent = res.message;
          errEl.style.display = "block";
        }
        return;
      }
      modalLocked = false;
      closeModal(true);
      showToast("Kata sandi berhasil diperbarui! Selamat datang kembali.");
      if (res.session) {
        enterApp(res.session);
      } else {
        showLoginScreen();
      }
    };
    const recForm = document.getElementById("recPwdForm");
    if (recForm) recForm.addEventListener("submit", (e) => { e.preventDefault(); submitRec(); });
    const recBtn = document.getElementById("recPwdSave");
    if (recBtn) recBtn.onclick = submitRec;
    setTimeout(() => {
      const inp = document.getElementById("recNewPwd");
      if (inp) inp.focus();
    }, 60);
  }

  // ==================== LOGIN SCREEN CONTROLLER ====================
  function setAuthScreenMode(mode) {
    authScreenMode = mode === "register" ? "register" : mode === "forgot" ? "forgot" : "login";
    const isReg = authScreenMode === "register";
    const isForgot = authScreenMode === "forgot";
    const isLogin = authScreenMode === "login";
    const loginForm = document.getElementById("loginForm");
    const regForm = document.getElementById("registerForm");
    const forgotForm = document.getElementById("forgotForm");
    const roleTabs = document.getElementById("loginRoleTabs");
    const demoBox = document.getElementById("loginDemoBox");
    const authSwitch = document.getElementById("loginAuthSwitch");
    const titleEl = document.getElementById("loginCardTitle");
    const subEl = document.getElementById("loginCardSubtitle");
    const btnLoginMode = document.getElementById("btnModeLogin");
    const btnRegMode = document.getElementById("btnModeRegister");
    const errEl = document.getElementById("loginError");
    const okEl = document.getElementById("loginSuccess");
    const forgotRes = document.getElementById("forgotResult");

    if (loginForm) loginForm.style.display = isLogin ? "flex" : "none";
    if (regForm) regForm.style.display = isReg ? "flex" : "none";
    if (forgotForm) forgotForm.style.display = isForgot ? "flex" : "none";
    if (roleTabs) roleTabs.style.display = isLogin ? "grid" : "none";
    if (demoBox) demoBox.style.display = (isLogin && !isSupaActive()) ? "block" : "none";
    if (authSwitch) authSwitch.style.display = isForgot ? "none" : "grid";
    if (titleEl) {
      titleEl.textContent = isForgot ? "Lupa Kata Sandi" : isReg ? "Daftar Akun Baru" : "Masuk ke Aplikasi";
    }
    if (subEl) {
      subEl.textContent = isForgot
        ? "Pemulihan akun melalui email pendaftaran awal"
        : isReg
          ? "Buat akun User (Guru PAK-BP) baru"
          : "Pilih jenis akun dan masukkan kredensial Anda";
    }
    if (btnLoginMode) btnLoginMode.classList.toggle("active", isLogin);
    if (btnRegMode) btnRegMode.classList.toggle("active", isReg);
    if (errEl) errEl.style.display = "none";
    if (okEl && !isLogin) okEl.style.display = "none";
    if (forgotRes && !isForgot) {
      forgotRes.style.display = "none";
      forgotRes.innerHTML = "";
    }
    if (isReg) populateRegMgmpDropdown();
    if (!currentSession) syncHashRoute(authScreenMode);
  }

  function setLoginRole(role) {
    selectedLoginRole = ["admin", "mgmp", "pengawas", "user"].includes(role) ? role : "user";
    document.querySelectorAll("#loginRoleTabs .login-role-tab").forEach(tab => {
      const active = tab.dataset.loginRole === selectedLoginRole;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    const submitBtn = document.getElementById("loginSubmitBtn");
    const roleHint = document.getElementById("loginRoleHint");
    if (submitBtn) {
      submitBtn.textContent =
        selectedLoginRole === "admin" ? "Masuk sebagai Master Admin"
        : selectedLoginRole === "mgmp" ? "Masuk sebagai Ketua MGMP"
        : selectedLoginRole === "pengawas" ? "Masuk sebagai Pengawas"
        : "Masuk sebagai User (Guru)";
      submitBtn.classList.toggle("admin-mode", selectedLoginRole === "admin");
      submitBtn.classList.toggle("mgmp-mode", selectedLoginRole === "mgmp");
      submitBtn.classList.toggle("pengawas-mode", selectedLoginRole === "pengawas");
    }
    if (roleHint) {
      roleHint.textContent =
        selectedLoginRole === "admin" ? "Akses Penuh & Master Template"
        : selectedLoginRole === "mgmp" ? "Admin Lokal MGMP PAK SMP"
        : selectedLoginRole === "pengawas" ? "Hanya Baca (Read-Only)"
        : "Akses Perangkat Guru";
    }
    const errEl = document.getElementById("loginError");
    if (errEl) errEl.style.display = "none";
  }

  function syncAuthProviderUI() {
    const supaOn = isSupaActive();
    const pill = document.getElementById("authProviderPill");
    if (pill) {
      pill.textContent = supaOn ? "Mode Online • Supabase Auth" : "Mode Lokal (localStorage)";
      pill.classList.toggle("is-online", supaOn);
    }
    const forgotCallout = document.getElementById("forgotCalloutText");
    const forgotBtn = document.getElementById("forgotSubmitBtn");
    if (forgotCallout && supaOn) {
      forgotCallout.innerHTML = 'Berlaku untuk akun <strong>Guru, Pengawas, Ketua MGMP,</strong> dan <strong>Master Admin</strong>. Sistem <strong>Supabase Auth</strong> akan mengirim <strong>tautan atur ulang kata sandi resmi</strong> langsung ke kotak masuk email pendaftaran awal Anda.';
    }
    if (forgotBtn && supaOn) {
      forgotBtn.textContent = "Kirim Tautan Reset ke Email";
    }
    const regPwd = document.getElementById("regPassword");
    const regConf = document.getElementById("regConfirm");
    if (supaOn && regPwd) { regPwd.placeholder = "min. 8 (A-Z, a-z, 0-9)"; regPwd.minLength = 8; }
    if (supaOn && regConf) { regConf.placeholder = "ulangi sandi"; regConf.minLength = 8; }
  }

  function showLoginScreen(initialMode) {
    syncBrandLogos();
    syncAuthProviderUI();
    document.body.classList.remove("pengawas-mode", "pengawas-blurred");
    const loginScreen = document.getElementById("loginScreen");
    const appShell = document.getElementById("appShell");
    if (loginScreen) loginScreen.style.display = "flex";
    if (appShell) appShell.style.display = "none";
    const errEl = document.getElementById("loginError");
    const okEl = document.getElementById("loginSuccess");
    if (errEl) errEl.style.display = "none";
    if (okEl) okEl.style.display = "none";
    const mode = PUBLIC_AUTH_ROUTES.includes(initialMode) ? initialMode : "login";
    setAuthScreenMode(mode);
    setLoginRole(selectedLoginRole);
    syncHashRoute(mode);
  }

  function renderLayoutEditorFormFields(formId) {
    const cfg = window.SIAP_EXPORT ? window.SIAP_EXPORT.getLayoutConfig(state) : window.SIPAK_DATA.DEFAULT_LAYOUT;
    return `
      <form id="${formId}" class="form-grid">
        <div class="form-field">
          <label>Ukuran Kertas</label>
          <select class="select" name="paperSize">
            <option value="A4" ${cfg.paperSize === "A4" ? "selected" : ""}>A4 (210 × 297 mm)</option>
            <option value="F4" ${cfg.paperSize === "F4" ? "selected" : ""}>F4 / Folio (215 × 330 mm)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Orientasi Halaman</label>
          <select class="select" name="orientation">
            <option value="landscape" ${cfg.orientation === "landscape" ? "selected" : ""}>Landscape (Mendatar)</option>
            <option value="portrait" ${cfg.orientation === "portrait" ? "selected" : ""}>Portrait (Tegak)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Margin Kertas</label>
          <select class="select" name="marginMm">
            <option value="10" ${cfg.marginMm === 10 ? "selected" : ""}>Sempit (10 mm)</option>
            <option value="12" ${cfg.marginMm === 12 ? "selected" : ""}>Standar (12 mm)</option>
            <option value="15" ${cfg.marginMm === 15 ? "selected" : ""}>Normal (15 mm)</option>
            <option value="20" ${cfg.marginMm === 20 ? "selected" : ""}>Lebar (20 mm)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Jenis Huruf (Font)</label>
          <select class="select" name="fontFamily">
            <option value="Calibri" ${cfg.fontFamily === "Calibri" ? "selected" : ""}>Calibri (Modern)</option>
            <option value="Times New Roman" ${cfg.fontFamily === "Times New Roman" ? "selected" : ""}>Times New Roman (Resmi)</option>
            <option value="Arial" ${cfg.fontFamily === "Arial" ? "selected" : ""}>Arial (Bersih)</option>
            <option value="Georgia" ${cfg.fontFamily === "Georgia" ? "selected" : ""}>Georgia (Editorial)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Ukuran Font Isi</label>
          <select class="select" name="fontSizePt">
            <option value="8.5" ${cfg.fontSizePt === 8.5 ? "selected" : ""}>8.5 pt (Padat)</option>
            <option value="9.5" ${cfg.fontSizePt === 9.5 ? "selected" : ""}>9.5 pt (Standar)</option>
            <option value="10.5" ${cfg.fontSizePt === 10.5 ? "selected" : ""}>10.5 pt (Besar)</option>
          </select>
        </div>
        <div class="form-field">
          <label>Logo Kop Surat</label>
          <select class="select" name="kopLogoMode">
            <option value="dinas-sekolah" ${cfg.kopLogoMode === "dinas-sekolah" ? "selected" : ""}>Dinas (Kiri) &amp; Sekolah (Kanan)</option>
            <option value="sekolah" ${cfg.kopLogoMode === "sekolah" ? "selected" : ""}>Logo Sekolah Saja</option>
            <option value="none" ${cfg.kopLogoMode === "none" ? "selected" : ""}>Tanpa Logo</option>
          </select>
        </div>
        ${formId === "inlineLayoutForm" ? `
          <div class="form-field full" style="flex-direction:row;justify-content:flex-end;">
            <button type="submit" class="btn btn-sm btn-primary">Simpan Pengaturan Tampilan</button>
          </div>
        ` : ""}
      </form>
    `;
  }

  function applyLayoutFromForm(formEl) {
    const fd = new FormData(formEl);
    state.layout = {
      paperSize: fd.get("paperSize") === "F4" ? "F4" : "A4",
      orientation: fd.get("orientation") === "portrait" ? "portrait" : "landscape",
      marginMm: Number(fd.get("marginMm")) || 12,
      fontFamily: fd.get("fontFamily") || "Calibri",
      fontSizePt: Number(fd.get("fontSizePt")) || 9.5,
      kopLogoMode: fd.get("kopLogoMode") || "dinas-sekolah"
    };
    saveState("Pengaturan tampilan cetak & ekspor berhasil disimpan.");
  }

  function openLayoutEditorModal() {
    if (blockIfPengawas("ubah tampilan cetak")) return;
    openModal(
      "Atur Tampilan Cetak & Ekspor (Layout Editor)",
      renderLayoutEditorFormFields("modalLayoutForm"),
      `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave">Simpan Layout</button>
      `
    );
    document.getElementById("modalCancel").onclick = closeModal;
    document.getElementById("modalSave").onclick = () => {
      applyLayoutFromForm(document.getElementById("modalLayoutForm"));
      closeModal();
      renderCurrentPage();
    };
  }

  function enterApp(session) {
    currentSession = session;
    activeUnitFilter = "all";
    const loginScreen = document.getElementById("loginScreen");
    const appShell = document.getElementById("appShell");
    if (loginScreen) loginScreen.style.display = "none";
    if (appShell) appShell.style.display = "flex";

    // Multi-Tenant workspace selection
    let promptFirstClone = false;
    if (session.role === "admin") {
      activeWorkspaceId = "master";
      state = loadMasterTemplate();
    } else if (session.role === "pengawas") {
      const gurus = getVisibleGurusInScope();
      if (gurus.length > 0) {
        activeWorkspaceId = gurus[0].id;
        state = loadWorkspaceById(activeWorkspaceId);
      } else {
        activeWorkspaceId = "master";
        state = loadMasterTemplate();
      }
    } else {
      // 'user' (Guru) or 'mgmp' (Ketua MGMP PAK SMP — Admin Lokal)
      activeWorkspaceId = session.userId;
      const existing = loadUserWorkspace(session.userId);
      if (existing) {
        state = existing;
      } else {
        state = loadMasterTemplate();
        promptFirstClone = true;
      }
    }

    const requestedRoute = pendingRoute || parseHashRoute();
    pendingRoute = null;
    const initialPage = (requestedRoute && ROUTE_PERMISSIONS[requestedRoute] && canAccessRoute(requestedRoute))
      ? requestedRoute
      : (canAccessRoute(ui.page) ? ui.page : "dashboard");
    navigate(initialPage);

    if (session.mustChangePassword) {
      openChangeOwnPasswordModal(true, () => {
        if (promptFirstClone) openCloneMasterModal(true);
      });
    } else if (promptFirstClone) {
      openCloneMasterModal(true);
    }

    // Muat indeks & snapshot terbaru dari Supabase Cloud secara asinkron
    if (isSupaActive()) {
      window.SIAP_SUPA.refreshWorkspaceIndex().then(async (idxRes) => {
        if (!idxRes.ok && idxRes.schemaReady === false) {
          cloudSchemaReady = false;
          cloudSyncStatus = "needs-sql";
          cloudSyncNote = idxRes.message;
          renderWorkspaceBar();
          return;
        }
        const loaded = await pullWorkspaceFromCloud(activeWorkspaceId, false);
        if (!loaded && !isPengawas() && activeWorkspaceId === getOwnWorkspaceId()) {
          // Belum pernah tersimpan di cloud — tandai siap
          cloudSyncStatus = "local";
          cloudSyncNote = "Klik '☁ Simpan' atau edit data untuk menyinkronkan ke cloud.";
          renderWorkspaceBar();
        }
      });
    }
  }

  // ==================== MODALS (CRUD) ====================
  function openCpUmumModal() {
    if (blockIfPengawas("edit CP")) return;
    openModal(
      "Edit CP Umum & Rasional Fase D",
      `
        <form id="cpUmumForm" class="form-grid">
          <div class="form-field full">
            <label>Rujukan Regulasi</label>
            <input class="input" name="regulasi" value="${esc(state.cpUmum.regulasi)}">
          </div>
          <div class="form-field full">
            <label>Rasional Fase D</label>
            <textarea class="textarea" name="rasional" style="min-height:110px;">${esc(state.cpUmum.rasional)}</textarea>
          </div>
          <div class="form-field full">
            <label>Deskripsi Capaian Pembelajaran Akhir Fase D</label>
            <textarea class="textarea" name="teks" style="min-height:140px;">${esc(state.cpUmum.teks)}</textarea>
          </div>
        </form>
      `,
      `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave">Simpan CP</button>
      `
    );
    document.getElementById("modalCancel").onclick = closeModal;
    document.getElementById("modalSave").onclick = () => {
      const fd = new FormData(document.getElementById("cpUmumForm"));
      state.cpUmum.regulasi = fd.get("regulasi").trim();
      state.cpUmum.rasional = fd.get("rasional").trim();
      state.cpUmum.teks = fd.get("teks").trim();
      saveState("CP Umum Fase D berhasil diperbarui.");
      closeModal();
      renderCurrentPage();
    };
  }

  function openSubCpModal(elId, subId) {
    if (blockIfPengawas("edit CP")) return;
    const el = state.elemen.find(e => e.id === elId);
    const sub = el && el.subelemen.find(s => s.id === subId);
    if (!el || !sub) return;
    openModal(
      `Edit Subelemen CP — ${el.nama}`,
      `
        <form id="subCpForm" class="form-grid">
          <div class="form-field full">
            <label>Nama Subelemen</label>
            <input class="input" name="nama" value="${esc(sub.nama)}">
          </div>
          <div class="form-field full">
            <label>Rumusan Capaian Pembelajaran</label>
            <textarea class="textarea" name="cp" style="min-height:120px;">${esc(sub.cp)}</textarea>
          </div>
        </form>
      `,
      `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave">Simpan</button>
      `
    );
    document.getElementById("modalCancel").onclick = closeModal;
    document.getElementById("modalSave").onclick = () => {
      const fd = new FormData(document.getElementById("subCpForm"));
      sub.nama = fd.get("nama").trim();
      sub.cp = fd.get("cp").trim();
      saveState("Subelemen CP berhasil diperbarui.");
      closeModal();
      renderCurrentPage();
    };
  }

  function openTpModal(existingTp) {
    if (blockIfPengawas("tambah/edit TP")) return;
    const isEdit = !!existingTp;
    const tp = existingTp || {
      id: "tp-" + ui.grade + "-" + Date.now(),
      grade: ui.grade,
      semester: 1,
      order: getGradeTps(ui.grade).length + 1,
      code: `${ui.grade}.${getGradeTps(ui.grade).length + 1}`,
      bab: "",
      elemenId: state.elemen[0].id,
      subelemen: state.elemen[0].subelemen[0].nama,
      tp: "",
      lingkupMateri: "",
      indikator: "",
      ayat: "",
      dimensiP5: "Beriman & Bertakwa; Mandiri",
      asesmen: "Diskusi, refleksi, tes tulis",
      sumber: `Alkitab, Buku Siswa PAK-BP Kelas ${GRADE_ROMAN[ui.grade]}`,
      jp: 4
    };

    const currentEl = getElemenById(tp.elemenId);

    openModal(
      isEdit ? `Edit TP ${tp.code} (Kelas ${GRADE_ROMAN[tp.grade]})` : `Tambah TP Baru (Kelas ${GRADE_ROMAN[ui.grade]})`,
      `
        <form id="tpForm" class="form-grid">
          <div class="form-field">
            <label>Kode TP *</label>
            <input class="input" name="code" required value="${esc(tp.code)}" placeholder="cth: 7.15">
          </div>
          <div class="form-field">
            <label>Semester *</label>
            <select class="select" name="semester">
              <option value="1" ${tp.semester === 1 ? "selected" : ""}>Semester 1 (Ganjil)</option>
              <option value="2" ${tp.semester === 2 ? "selected" : ""}>Semester 2 (Genap)</option>
            </select>
          </div>
          <div class="form-field">
            <label>Elemen CP</label>
            <select class="select" name="elemenId" id="tpModalElemen">
              ${state.elemen.map(el => `<option value="${el.id}" ${el.id === tp.elemenId ? "selected" : ""}>${esc(el.nama)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field">
            <label>Subelemen</label>
            <select class="select" name="subelemen" id="tpModalSub">
              ${currentEl.subelemen.map(s => `<option value="${esc(s.nama)}" ${s.nama === tp.subelemen ? "selected" : ""}>${esc(s.nama)}</option>`).join("")}
            </select>
          </div>
          <div class="form-field full">
            <label>Bab / Judul Topik *</label>
            <input class="input" name="bab" required value="${esc(tp.bab)}" placeholder="cth: Bab 15: Kasih yang Mengubahkan">
          </div>
          <div class="form-field full">
            <label>Rumusan Tujuan Pembelajaran (TP) *</label>
            <textarea class="textarea" name="tp" required>${esc(tp.tp)}</textarea>
          </div>
          <div class="form-field full">
            <label>Lingkup Materi</label>
            <input class="input" name="lingkupMateri" value="${esc(tp.lingkupMateri)}">
          </div>
          <div class="form-field full">
            <label>Indikator Ketercapaian (untuk ATP)</label>
            <textarea class="textarea" name="indikator" style="min-height:60px;">${esc(tp.indikator)}</textarea>
          </div>
          <div class="form-field">
            <label>Referensi Ayat Alkitab</label>
            <input class="input" name="ayat" value="${esc(tp.ayat)}" placeholder="cth: Yohanes 3:16">
          </div>
          <div class="form-field">
            <label>Alokasi Waktu (JP) *</label>
            <input type="number" min="1" max="24" class="input" name="jp" required value="${tp.jp}">
          </div>
          <div class="form-field">
            <label>Dimensi Profil Pelajar Pancasila</label>
            <input class="input" name="dimensiP5" value="${esc(tp.dimensiP5)}">
          </div>
          <div class="form-field">
            <label>Bentuk Asesmen</label>
            <input class="input" name="asesmen" value="${esc(tp.asesmen)}">
          </div>
          <div class="form-field full">
            <label>Sumber Belajar</label>
            <input class="input" name="sumber" value="${esc(tp.sumber)}">
          </div>
        </form>
      `,
      `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave">${isEdit ? "Simpan Perubahan" : "Tambahkan TP"}</button>
      `
    );

    const elSelect = document.getElementById("tpModalElemen");
    const subSelect = document.getElementById("tpModalSub");
    elSelect.onchange = () => {
      const selected = getElemenById(elSelect.value);
      subSelect.innerHTML = selected.subelemen.map(s => `<option value="${esc(s.nama)}">${esc(s.nama)}</option>`).join("");
    };

    document.getElementById("modalCancel").onclick = closeModal;
    document.getElementById("modalSave").onclick = () => {
      const form = document.getElementById("tpForm");
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const updated = {
        ...tp,
        code: fd.get("code").trim(),
        semester: Number(fd.get("semester")),
        elemenId: fd.get("elemenId"),
        subelemen: fd.get("subelemen"),
        bab: fd.get("bab").trim(),
        tp: fd.get("tp").trim(),
        lingkupMateri: fd.get("lingkupMateri").trim(),
        indikator: fd.get("indikator").trim(),
        ayat: fd.get("ayat").trim(),
        jp: Math.max(1, Number(fd.get("jp")) || 2),
        dimensiP5: fd.get("dimensiP5").trim(),
        asesmen: fd.get("asesmen").trim(),
        sumber: fd.get("sumber").trim()
      };

      if (isEdit) {
        const idx = state.tpList.findIndex(x => x.id === tp.id);
        if (idx >= 0) state.tpList[idx] = updated;
        saveState(`TP ${updated.code} berhasil diperbarui.`);
      } else {
        state.tpList.push(updated);
        state.kktp[updated.id] = window.SIPAK_DATA.buildDefaultKktpForTp(updated);
        saveState(`TP ${updated.code} berhasil ditambahkan.`);
      }
      closeModal();
      renderCurrentPage();
    };
  }

  function openKktpModal(tpId) {
    if (blockIfPengawas("edit KKTP")) return;
    const tp = state.tpList.find(t => t.id === tpId);
    if (!tp) return;
    const k = ensureKktp(tp);

    let fields = "";
    if (ui.kktpMode === "rubrik") {
      fields = `
        <div class="form-field full"><label>Baru Berkembang</label><textarea class="textarea" name="baru">${esc(k.rubrik.baru)}</textarea></div>
        <div class="form-field full"><label>Layak</label><textarea class="textarea" name="layak">${esc(k.rubrik.layak)}</textarea></div>
        <div class="form-field full"><label>Cakap (Tuntas)</label><textarea class="textarea" name="cakap">${esc(k.rubrik.cakap)}</textarea></div>
        <div class="form-field full"><label>Mahir</label><textarea class="textarea" name="mahir">${esc(k.rubrik.mahir)}</textarea></div>
      `;
    } else if (ui.kktpMode === "deskripsi") {
      fields = k.deskripsi.map((d, i) => `
        <div class="form-field full">
          <label>Kriteria ${i + 1}</label>
          <textarea class="textarea" name="desk_${i}" style="min-height:60px;">${esc(d.teks)}</textarea>
        </div>
      `).join("") + `
        <div class="form-field full">
          <label>Tambah Kriteria Baru (Opsional)</label>
          <input class="input" name="desk_new" placeholder="Kosongkan jika tidak menambah...">
        </div>
      `;
    } else {
      fields = `
        <div class="form-field full"><label>Ambang Ketuntasan (KKM / Nilai Minimal)</label><input type="number" min="50" max="100" class="input" name="kkm" value="${k.interval.kkm}"></div>
        <div class="form-field full"><label>Interval 0–40% (Belum Mencapai)</label><textarea class="textarea" name="b1" style="min-height:60px;">${esc(k.interval.b1)}</textarea></div>
        <div class="form-field full"><label>Interval 41–65% (Remedial Sebagian)</label><textarea class="textarea" name="b2" style="min-height:60px;">${esc(k.interval.b2)}</textarea></div>
        <div class="form-field full"><label>Interval 66–85% (Sudah Mencapai)</label><textarea class="textarea" name="b3" style="min-height:60px;">${esc(k.interval.b3)}</textarea></div>
        <div class="form-field full"><label>Interval 86–100% (Pengayaan)</label><textarea class="textarea" name="b4" style="min-height:60px;">${esc(k.interval.b4)}</textarea></div>
      `;
    }

    openModal(
      `Edit KKTP — ${tp.code} (${ui.kktpMode.toUpperCase()})`,
      `<form id="kktpForm" class="form-grid">${fields}</form>`,
      `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave">Simpan KKTP</button>
      `
    );

    document.getElementById("modalCancel").onclick = closeModal;
    document.getElementById("modalSave").onclick = () => {
      const fd = new FormData(document.getElementById("kktpForm"));
      if (ui.kktpMode === "rubrik") {
        k.rubrik.baru = fd.get("baru").trim();
        k.rubrik.layak = fd.get("layak").trim();
        k.rubrik.cakap = fd.get("cakap").trim();
        k.rubrik.mahir = fd.get("mahir").trim();
      } else if (ui.kktpMode === "deskripsi") {
        k.deskripsi.forEach((d, i) => {
          d.teks = (fd.get(`desk_${i}`) || "").trim();
        });
        k.deskripsi = k.deskripsi.filter(d => d.teks.length > 0);
        const extra = (fd.get("desk_new") || "").trim();
        if (extra) k.deskripsi.push({ teks: extra, memadai: true });
        if (k.deskripsi.length === 0) k.deskripsi.push({ teks: "Memahami tujuan pembelajaran.", memadai: true });
      } else {
        k.interval.kkm = Math.min(100, Math.max(50, Number(fd.get("kkm")) || 75));
        k.interval.b1 = fd.get("b1").trim();
        k.interval.b2 = fd.get("b2").trim();
        k.interval.b3 = fd.get("b3").trim();
        k.interval.b4 = fd.get("b4").trim();
      }
      saveState(`KKTP ${tp.code} berhasil diperbarui.`);
      closeModal();
      renderCurrentPage();
    };
  }

  // ==================== WORD / PDF UPLOAD & AUTO-READER ====================
  let pendingUploadTarget = null;

  async function handleDocUpload(file, target) {
    if (blockIfPengawas("upload dokumen")) return;
    if (!window.SIPAK_IMPORTER) {
      alert("Modul pembaca dokumen belum termuat.");
      return;
    }
    openModal(
      `Membaca File ${file.name}...`,
      `<div style="text-align:center;padding:34px 16px;color:var(--ink-secondary);">
        <div style="font-size:15px;font-weight:700;color:var(--primary-dark);margin-bottom:6px;">Sedang mengekstrak &amp; membaca isi dokumen...</div>
        <div style="font-size:12.5px;color:var(--ink-muted);">Mohon tunggu sebentar. File Word (.docx/.doc) atau PDF diproses langsung di browser Anda.</div>
      </div>`,
      `<button class="btn" id="modalCancel">Tutup</button>`,
      false
    );
    document.getElementById("modalCancel").onclick = closeModal;

    try {
      const extracted = await window.SIPAK_IMPORTER.readDocumentFile(file);
      if (target === "cp") {
        const parsed = window.SIPAK_IMPORTER.parseCP(extracted, state);
        openCpImportPreview(extracted, parsed);
      } else if (target === "tp" || target === "atp") {
        const parsed = window.SIPAK_IMPORTER.parseTPorATP(extracted, state, target, ui.grade);
        openTpAtpImportPreview(extracted, parsed, target);
      } else if (target === "kktp") {
        const parsed = window.SIPAK_IMPORTER.parseKKTP(extracted, state, ui.grade, ui.kktpMode);
        openKktpImportPreview(extracted, parsed);
      }
    } catch (err) {
      openModal(
        "Gagal Membaca File",
        `<div class="callout" style="background:var(--rose-soft);border-color:#EBC4CC;color:#7E2632;margin-bottom:0;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--rose);"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <div><strong>Tidak dapat membaca "${esc(file.name)}":</strong><br>${esc(err.message || err)}</div>
        </div>`,
        `<button class="btn btn-primary" id="modalCancel">Mengerti</button>`,
        false
      );
      document.getElementById("modalCancel").onclick = closeModal;
    }
  }

  function renderImportMetaAndTabs(extracted, summaryText, tab) {
    return `
      <div class="import-meta-bar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="badge badge-el-1">${esc(extracted.format)}</span>
          <strong>${esc(extracted.fileName)}</strong>
          ${extracted.pageCount ? `<span style="color:var(--ink-muted);">(${extracted.pageCount} halaman)</span>` : ""}
        </div>
        <span class="badge badge-ok">${esc(summaryText)}</span>
      </div>
      <div class="tabs" style="margin-bottom:14px;">
        <button class="tab-btn ${tab === "parsed" ? "active" : ""}" data-imp-tab="parsed">Hasil Baca Otomatis</button>
        <button class="tab-btn ${tab === "raw" ? "active" : ""}" data-imp-tab="raw">Teks Asli Dokumen</button>
      </div>
    `;
  }

  function openCpImportPreview(extracted, parsed) {
    let activeTab = "parsed";
    const foundCount = (parsed.rasional ? 1 : 0) + (parsed.cpUmum ? 1 : 0) + parsed.subelemenUpdates.length;
    const subChecked = parsed.subelemenUpdates.map(() => true);
    let incReg = !!parsed.regulasi;
    let incRas = !!parsed.rasional;
    let incUmum = !!parsed.cpUmum;

    function render() {
      const summary = foundCount > 0 ? `${foundCount} bagian CP terdeteksi` : "Teks terbaca (0 bagian cocok otomatis)";
      const body = `
        ${renderImportMetaAndTabs(extracted, summary, activeTab)}
        ${activeTab === "raw" ? `<div class="import-raw-box">${esc(extracted.rawText || "(Kosong)")}</div>` : `
          ${foundCount === 0 ? `
            <div class="callout" style="margin-bottom:10px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <div>Belum ada nama elemen/subelemen standar yang terdeteksi otomatis. Silakan cek tab <strong>Teks Asli Dokumen</strong> untuk melihat hasil pembacaan file.</div>
            </div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
              ${parsed.regulasi ? `<label style="display:flex;gap:8px;padding:9px 11px;border:1px solid var(--border);border-radius:8px;background:#FAF9F5;"><input type="checkbox" id="impCpReg" ${incReg ? "checked" : ""}><div><strong>Rujukan / Regulasi:</strong> ${esc(parsed.regulasi)}</div></label>` : ""}
              ${parsed.rasional ? `<label style="display:flex;gap:8px;padding:9px 11px;border:1px solid var(--border);border-radius:8px;background:#FAF9F5;"><input type="checkbox" id="impCpRas" ${incRas ? "checked" : ""}><div><strong>Rasional Fase D:</strong> ${esc(parsed.rasional.slice(0, 220))}${parsed.rasional.length > 220 ? "..." : ""}</div></label>` : ""}
              ${parsed.cpUmum ? `<label style="display:flex;gap:8px;padding:9px 11px;border:1px solid var(--border);border-radius:8px;background:#FAF9F5;"><input type="checkbox" id="impCpUmum" ${incUmum ? "checked" : ""}><div><strong>CP Umum Fase D:</strong> ${esc(parsed.cpUmum.slice(0, 260))}${parsed.cpUmum.length > 260 ? "..." : ""}</div></label>` : ""}
            </div>
            ${parsed.subelemenUpdates.length ? `
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th class="center" style="width:40px;">Pilih</th><th style="width:170px;">Elemen / Subelemen</th><th>Rumusan CP Terbaca</th></tr></thead>
                  <tbody>
                    ${parsed.subelemenUpdates.map((u, i) => `
                      <tr>
                        <td class="center"><input type="checkbox" data-imp-sub="${i}" ${subChecked[i] ? "checked" : ""}></td>
                        <td><div class="cell-title">${esc(u.subNama)}</div><div class="cell-sub">${esc(u.elemenNama)}</div></td>
                        <td style="font-size:12.2px;">${esc(u.cp)}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            ` : ""}
          `}
        `}
      `;
      const footer = `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave" ${foundCount === 0 ? "disabled" : ""}>Terapkan ke CP</button>
      `;
      openModal("Pratinjau Upload CP (Word / PDF)", body, footer, true);

      document.querySelectorAll("[data-imp-tab]").forEach(b => b.onclick = () => { activeTab = b.dataset.impTab; render(); });
      const regEl = document.getElementById("impCpReg"); if (regEl) regEl.onchange = () => incReg = regEl.checked;
      const rasEl = document.getElementById("impCpRas"); if (rasEl) rasEl.onchange = () => incRas = rasEl.checked;
      const umEl = document.getElementById("impCpUmum"); if (umEl) umEl.onchange = () => incUmum = umEl.checked;
      document.querySelectorAll("[data-imp-sub]").forEach(cb => cb.onchange = () => { subChecked[Number(cb.dataset.impSub)] = cb.checked; });
      document.getElementById("modalCancel").onclick = closeModal;
      document.getElementById("modalSave").onclick = () => {
        let applied = 0;
        if (incReg && parsed.regulasi) { state.cpUmum.regulasi = parsed.regulasi; applied++; }
        if (incRas && parsed.rasional) { state.cpUmum.rasional = parsed.rasional; applied++; }
        if (incUmum && parsed.cpUmum) { state.cpUmum.teks = parsed.cpUmum; applied++; }
        parsed.subelemenUpdates.forEach((u, i) => {
          if (!subChecked[i]) return;
          const el = state.elemen.find(e => e.id === u.elemenId);
          const sub = el && el.subelemen.find(s => s.id === u.subId);
          if (sub) { sub.cp = u.cp; applied++; }
        });
        saveState(`${applied} bagian CP berhasil diperbarui dari ${extracted.fileName}.`);
        closeModal();
        renderCurrentPage();
      };
    }
    render();
  }

  function openTpAtpImportPreview(extracted, parsed, target) {
    let activeTab = "parsed";
    let importMode = "append"; // 'append' | 'replace'
    const items = parsed.items;
    const label = target.toUpperCase();

    function render() {
      const selectedCount = items.filter(x => x.checked).length;
      const summary = `${items.length} baris ${label} terdeteksi`;
      const body = `
        ${renderImportMetaAndTabs(extracted, summary, activeTab)}
        ${activeTab === "raw" ? `<div class="import-raw-box">${esc(extracted.rawText || "(Kosong)")}</div>` : `
          ${items.length === 0 ? `
            <div class="callout" style="margin-bottom:10px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <div>Belum ditemukan baris tabel atau daftar ${label} yang terstruktur otomatis. Buka tab <strong>Teks Asli Dokumen</strong> untuk memeriksa teks yang terbaca dari file Anda.</div>
            </div>
          ` : `
            <div class="import-mode-row">
              <span style="color:var(--ink-muted);">Mode Impor (Kelas ${GRADE_ROMAN[ui.grade]}):</span>
              <label><input type="radio" name="tpImpMode" value="append" ${importMode === "append" ? "checked" : ""}><span>Tambahkan ke daftar yang ada</span></label>
              <label><input type="radio" name="tpImpMode" value="replace" ${importMode === "replace" ? "checked" : ""}><span>Ganti semua ${label} Kelas ${GRADE_ROMAN[ui.grade]}</span></label>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="center" style="width:40px;"><input type="checkbox" id="impSelectAll" ${selectedCount === items.length ? "checked" : ""}></th>
                    <th class="center" style="width:62px;">Kode</th>
                    <th class="center" style="width:52px;">Smt</th>
                    <th style="width:155px;">Elemen</th>
                    <th>Bab &amp; Rumusan ${label}</th>
                    <th class="center" style="width:54px;">JP</th>
                  </tr>
                </thead>
                <tbody>
                  ${items.map((it, i) => {
                    const el = getElemenById(it.elemenId);
                    return `
                      <tr>
                        <td class="center"><input type="checkbox" data-imp-row="${i}" ${it.checked ? "checked" : ""}></td>
                        <td class="center"><span class="badge-code">${esc(it.code)}</span></td>
                        <td class="center">${it.semester}</td>
                        <td><span class="badge ${el.badgeClass}" style="font-size:10.5px;">${esc(el.nama)}</span><div class="cell-sub">${esc(it.subelemen)}</div></td>
                        <td style="font-size:12px;">
                          <div class="cell-title">${esc(it.bab)}</div>
                          <div>${esc(it.tp)}</div>
                          ${it.ayat ? `<span class="verse-pill">📖 ${esc(it.ayat)}</span>` : ""}
                        </td>
                        <td class="center"><strong>${it.jp}</strong></td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          `}
        `}
      `;
      const footer = `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave" ${selectedCount === 0 ? "disabled" : ""}>Impor ${selectedCount} ${label} Terpilih</button>
      `;
      openModal(`Pratinjau Upload ${label} (Word / PDF) — Kelas ${GRADE_ROMAN[ui.grade]}`, body, footer, true);

      document.querySelectorAll("[data-imp-tab]").forEach(b => b.onclick = () => { activeTab = b.dataset.impTab; render(); });
      document.querySelectorAll('input[name="tpImpMode"]').forEach(r => r.onchange = () => { importMode = r.value; });
      const selAll = document.getElementById("impSelectAll");
      if (selAll) selAll.onchange = () => { items.forEach(it => it.checked = selAll.checked); render(); };
      document.querySelectorAll("[data-imp-row]").forEach(cb => cb.onchange = () => {
        items[Number(cb.dataset.impRow)].checked = cb.checked;
        render();
      });
      document.getElementById("modalCancel").onclick = closeModal;
      document.getElementById("modalSave").onclick = () => {
        const chosen = items.filter(x => x.checked);
        if (!chosen.length) return;
        if (importMode === "replace") {
          // Remove existing TPs for active grade
          const oldIds = new Set(state.tpList.filter(t => t.grade === ui.grade).map(t => t.id));
          state.tpList = state.tpList.filter(t => t.grade !== ui.grade);
          oldIds.forEach(id => delete state.kktp[id]);
          [1, 2].forEach(s => { state.prosemSchedule[getProsemKey(ui.grade, s)] = {}; });
        }
        const existingMax = getGradeTps(ui.grade).length;
        chosen.forEach((it, idx) => {
          const newTp = {
            id: `tp-${ui.grade}-imp-${Date.now()}-${idx}`,
            grade: ui.grade,
            semester: it.semester,
            order: (it.semester === 1 ? 1 : 100) + existingMax + idx,
            code: it.code,
            bab: it.bab,
            elemenId: it.elemenId,
            subelemen: it.subelemen,
            tp: it.tp,
            lingkupMateri: it.lingkupMateri,
            indikator: it.indikator,
            ayat: it.ayat,
            dimensiP5: it.dimensiP5,
            asesmen: it.asesmen,
            sumber: it.sumber,
            jp: it.jp
          };
          state.tpList.push(newTp);
          state.kktp[newTp.id] = window.SIPAK_DATA.buildDefaultKktpForTp(newTp);
        });
        // Auto-refresh Prosem when replacing
        if (importMode === "replace") {
          [1, 2].forEach(sem => {
            const key = getProsemKey(ui.grade, sem);
            const { weeks } = ensureProsemStructures(ui.grade, sem);
            state.prosemSchedule[key] = window.SIPAK_DATA.autoDistributeProsem(
              state.tpList, ui.grade, sem, weeks, Number(state.identity.alokasiMinggu) || 2
            );
          });
        }
        saveState(`${chosen.length} ${label} berhasil diimpor ke Kelas ${GRADE_ROMAN[ui.grade]}.`);
        closeModal();
        renderCurrentPage();
      };
    }
    render();
  }

  function openKktpImportPreview(extracted, parsed) {
    let activeTab = "parsed";
    const matches = parsed.matches;
    const modeLabel = parsed.mode === "rubrik" ? "Rubrik 4 Level" : parsed.mode === "deskripsi" ? "Deskripsi Kriteria" : "Interval Nilai";

    function render() {
      const selectedCount = matches.filter(m => m.checked).length;
      const summary = `${matches.length} KKTP cocok (${modeLabel})`;
      const body = `
        ${renderImportMetaAndTabs(extracted, summary, activeTab)}
        ${activeTab === "raw" ? `<div class="import-raw-box">${esc(extracted.rawText || "(Kosong)")}</div>` : `
          ${matches.length === 0 ? `
            <div class="callout" style="margin-bottom:10px;">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <div>Belum ditemukan tabel KKTP yang cocok dengan kode TP (${GRADE_ROMAN[ui.grade]}). Pastikan dokumen memuat kode TP (mis. <code>${ui.grade}.1</code>) dan kolom Rubrik / Deskripsi / Interval. Cek tab <strong>Teks Asli Dokumen</strong> untuk melihat isi yang terbaca.</div>
            </div>
          ` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="center" style="width:40px;"><input type="checkbox" id="impKktpAll" ${selectedCount === matches.length ? "checked" : ""}></th>
                    <th class="center" style="width:65px;">Kode TP</th>
                    <th style="width:185px;">Bab / TP</th>
                    <th>Pratinjau Data (${esc(modeLabel)})</th>
                  </tr>
                </thead>
                <tbody>
                  ${matches.map((m, i) => `
                    <tr>
                      <td class="center"><input type="checkbox" data-imp-kktp="${i}" ${m.checked ? "checked" : ""}></td>
                      <td class="center"><span class="badge-code">${esc(m.tpCode)}</span></td>
                      <td><div class="cell-title">${esc(m.tpBab)}</div></td>
                      <td style="font-size:12px;">
                        ${parsed.mode === "rubrik" ? `<strong>Baru:</strong> ${esc(m.data.baru.slice(0, 70))}...<br><strong>Cakap:</strong> ${esc(m.data.cakap.slice(0, 70))}...` : ""}
                        ${parsed.mode === "deskripsi" ? m.data.map(d => `• ${esc(d.teks)} <em>(${d.memadai ? "Memadai" : "Belum"})</em>`).join("<br>") : ""}
                        ${parsed.mode === "interval" ? `<strong>KKM:</strong> ${m.data.kkm} | <strong>66–85%:</strong> ${esc(m.data.b3.slice(0, 75))}...` : ""}
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `}
        `}
      `;
      const footer = `
        <button class="btn" id="modalCancel">Batal</button>
        <button class="btn btn-primary" id="modalSave" ${selectedCount === 0 ? "disabled" : ""}>Terapkan ke KKTP (${selectedCount} TP)</button>
      `;
      openModal(`Pratinjau Upload KKTP — ${modeLabel}`, body, footer, true);

      document.querySelectorAll("[data-imp-tab]").forEach(b => b.onclick = () => { activeTab = b.dataset.impTab; render(); });
      const selAll = document.getElementById("impKktpAll");
      if (selAll) selAll.onchange = () => { matches.forEach(m => m.checked = selAll.checked); render(); };
      document.querySelectorAll("[data-imp-kktp]").forEach(cb => cb.onchange = () => {
        matches[Number(cb.dataset.impKktp)].checked = cb.checked;
        render();
      });
      document.getElementById("modalCancel").onclick = closeModal;
      document.getElementById("modalSave").onclick = () => {
        const chosen = matches.filter(m => m.checked);
        chosen.forEach(m => {
          const tp = state.tpList.find(t => t.id === m.tpId);
          if (!tp) return;
          const k = ensureKktp(tp);
          if (parsed.mode === "rubrik") {
            k.rubrik = { ...k.rubrik, ...m.data };
          } else if (parsed.mode === "deskripsi") {
            k.deskripsi = m.data;
          } else {
            k.interval = { ...k.interval, ...m.data };
          }
        });
        ui.kktpMode = parsed.mode;
        saveState(`${chosen.length} KKTP (${modeLabel}) berhasil diperbarui dari ${extracted.fileName}.`);
        closeModal();
        renderCurrentPage();
      };
    }
    render();
  }

  // ==================== EXPORTS ====================
  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function buildExportTableHtml() {
    const id = state.identity;
    const g = ui.grade;
    const gr = GRADE_ROMAN[g];
    let title = "";
    let tableHtml = "";

    if (ui.page === "modul" && ui.modulTpId) {
      const tp = state.tpList.find(t => t.id === ui.modulTpId);
      if (tp) {
        const m = ensureModul(tp);
        const k = ensureKktp(tp);
        const el = getElemenById(tp.elemenId);
        const dplChosen = (window.SIAP_MODUL ? window.SIAP_MODUL.DPL_LIST : [])
          .filter(d => m.dpl.includes(d.id))
          .map(d => `${d.kode}: ${d.full}`)
          .join("; ");
        title = `MODUL AJAR PEMBELAJARAN MENDALAM — ${tp.bab} (TP ${tp.code})`;
        tableHtml = `
          <table>
            <tr><th colspan="2" style="text-align:left;">A. IDENTITAS MODUL</th></tr>
            <tr><td style="width:28%;"><strong>Satuan Pendidikan / Guru</strong></td><td>${esc(id.sekolah)} — ${esc(id.namaGuru)}</td></tr>
            <tr><td><strong>Mata Pelajaran / Elemen</strong></td><td>${esc(id.mapel)} — ${esc(el.nama)} (${esc(tp.subelemen)})</td></tr>
            <tr><td><strong>Fase / Kelas / Semester</strong></td><td>Fase D / Kelas ${GRADE_ROMAN[tp.grade]} / Semester ${tp.semester}</td></tr>
            <tr><td><strong>Alokasi Waktu / Ayat</strong></td><td>${tp.jp} JP (${m.pertemuan} Pertemuan, ${m.durasiMenit} menit) • ${esc(tp.ayat)}</td></tr>
            <tr><th colspan="2" style="text-align:left;">B. TAHAP IDENTIFIKASI</th></tr>
            <tr><td><strong>Identifikasi Murid</strong></td><td>${esc(m.identifikasiMurid)}</td></tr>
            <tr><td><strong>Analisis Materi</strong></td><td>${esc(m.analisisMateri)}</td></tr>
            <tr><td><strong>8 Dimensi Profil Lulusan</strong></td><td>${esc(dplChosen)}</td></tr>
            <tr><th colspan="2" style="text-align:left;">C. DESAIN PEMBELAJARAN</th></tr>
            <tr><td><strong>CP &amp; Lintas Disiplin</strong></td><td>${esc(m.cpTeks)}<br><em>Lintas Disiplin:</em> ${esc(m.lintasDisiplin)}</td></tr>
            <tr><td><strong>Tujuan Pembelajaran</strong></td><td><strong>${esc(tp.code)}:</strong> ${esc(tp.tp)}<br><em>Indikator:</em> ${esc(tp.indikator)}</td></tr>
            <tr><td><strong>Praktik Pedagogis</strong></td><td>${esc(m.praktikPedagogis)}</td></tr>
            <tr><td><strong>Kemitraan Pembelajaran</strong></td><td>${esc(m.kemitraan)}</td></tr>
            <tr><td><strong>Lingkungan Pembelajaran</strong></td><td>${esc(m.lingkunganBelajar)}</td></tr>
            <tr><td><strong>Pemanfaatan Digital</strong></td><td>${esc(m.pemanfaatanDigital)}</td></tr>
            <tr><th colspan="2" style="text-align:left;">D. PENGALAMAN BELAJAR (MEMAHAMI, MENGAPLIKASI, MEREFLEKSI)</th></tr>
            <tr><td><strong>Pertanyaan Pemantik</strong></td><td>${esc(m.pertanyaanPemantik).replace(/\n/g, "<br>")}</td></tr>
            <tr><td><strong>Kegiatan Awal</strong></td><td>${esc(m.kegiatanAwal).replace(/\n/g, "<br>")}</td></tr>
            <tr><td><strong>1. Memahami</strong></td><td>${esc(m.langkahMemahami).replace(/\n/g, "<br>")}</td></tr>
            <tr><td><strong>2. Mengaplikasi</strong></td><td>${esc(m.langkahMengaplikasi).replace(/\n/g, "<br>")}</td></tr>
            <tr><td><strong>3. Merefleksi</strong></td><td>${esc(m.langkahMerefleksi).replace(/\n/g, "<br>")}</td></tr>
            <tr><td><strong>Kegiatan Penutup</strong></td><td>${esc(m.kegiatanPenutup).replace(/\n/g, "<br>")}</td></tr>
            <tr><th colspan="2" style="text-align:left;">E. ASESMEN PEMBELAJARAN</th></tr>
            <tr><td><strong>Awal (Diagnostik)</strong></td><td>${esc(m.asesmenAwal)}</td></tr>
            <tr><td><strong>Proses (Formatif)</strong></td><td>${esc(m.asesmenProses)}</td></tr>
            <tr><td><strong>Akhir (Sumatif)</strong></td><td>${esc(m.asesmenAkhir)}</td></tr>
            <tr><td><strong>Pengayaan &amp; Remedial</strong></td><td>${esc(m.pengayaanRemedial).replace(/\n/g, "<br>")}</td></tr>
            <tr><th colspan="2" style="text-align:left;">F. LAMPIRAN</th></tr>
            <tr><td><strong>LKPD</strong></td><td>${esc(m.lkpdRingkas).replace(/\n/g, "<br>")}</td></tr>
            <tr><td><strong>Bahan Bacaan</strong></td><td>${esc(m.bahanBacaan).replace(/\n/g, "<br>")}</td></tr>
            <tr><td><strong>Refleksi Guru</strong></td><td>${esc(m.refleksiGuru).replace(/\n/g, "<br>")}</td></tr>
          </table>
          <table>
            <thead><tr><th>Baru Berkembang</th><th>Layak</th><th>Cakap (Tuntas)</th><th>Mahir</th></tr></thead>
            <tbody><tr><td>${esc(k.rubrik.baru)}</td><td>${esc(k.rubrik.layak)}</td><td>${esc(k.rubrik.cakap)}</td><td>${esc(k.rubrik.mahir)}</td></tr></tbody>
          </table>
        `;
        return { title, tableHtml };
      }
    }

    if (ui.page === "cp") {
      title = `CAPAIAN PEMBELAJARAN (CP) FASE D — ${id.mapel}`;
      tableHtml = `
        <p><strong>Rujukan:</strong> ${esc(state.cpUmum.regulasi)}</p>
        <p><strong>Rasional:</strong> ${esc(state.cpUmum.rasional)}</p>
        <p><strong>CP Umum Fase D:</strong> ${esc(state.cpUmum.teks)}</p>
        <table>
          <thead><tr><th>No</th><th>Elemen</th><th>Subelemen</th><th>Capaian Pembelajaran</th></tr></thead>
          <tbody>
            ${(() => {
              let n = 1;
              return state.elemen.flatMap(el =>
                el.subelemen.map(s => `<tr><td style="text-align:center;">${n++}</td><td>${esc(el.nama)}</td><td>${esc(s.nama)}</td><td>${esc(s.cp)}</td></tr>`)
              ).join("");
            })()}
          </tbody>
        </table>
      `;
    } else if (ui.page === "tp") {
      title = `TUJUAN PEMBELAJARAN (TP) — KELAS ${gr}`;
      const list = getGradeTps(g);
      tableHtml = `
        <table>
          <thead><tr><th>Kode</th><th>Smt</th><th>Elemen &amp; Subelemen</th><th>Bab &amp; Rumusan TP</th><th>Ayat Rujukan</th><th>Dimensi P5</th><th>JP</th></tr></thead>
          <tbody>
            ${list.map(tp => {
              const el = getElemenById(tp.elemenId);
              return `<tr><td style="text-align:center;">${esc(tp.code)}</td><td style="text-align:center;">${tp.semester}</td><td>${esc(el.nama)} / ${esc(tp.subelemen)}</td><td><strong>${esc(tp.bab)}</strong><br>${esc(tp.tp)}</td><td>${esc(tp.ayat)}</td><td>${esc(tp.dimensiP5)}</td><td style="text-align:center;">${tp.jp}</td></tr>`;
            }).join("")}
            <tr><td colspan="6" style="text-align:right;font-weight:bold;">TOTAL JP</td><td style="text-align:center;font-weight:bold;">${sumJp(list)}</td></tr>
          </tbody>
        </table>
      `;
    } else if (ui.page === "atp") {
      title = `ALUR TUJUAN PEMBELAJARAN (ATP) — KELAS ${gr}`;
      const list = getGradeTps(g);
      let cum = 0;
      tableHtml = `
        <table>
          <thead><tr><th>No</th><th>Kode</th><th>Smt</th><th>Elemen / Subelemen</th><th>Tujuan Pembelajaran &amp; Indikator</th><th>P5, Asesmen &amp; Sumber</th><th>JP</th><th>Kum</th></tr></thead>
          <tbody>
            ${list.map((tp, i) => {
              cum += Number(tp.jp) || 0;
              const el = getElemenById(tp.elemenId);
              return `<tr><td style="text-align:center;">${i + 1}</td><td style="text-align:center;">${esc(tp.code)}</td><td style="text-align:center;">${tp.semester}</td><td>${esc(el.nama)}<br><em>${esc(tp.subelemen)}</em></td><td><strong>${esc(tp.bab)}</strong><br>${esc(tp.tp)}<br><em>Indikator:</em> ${esc(tp.indikator)}</td><td><strong>P5:</strong> ${esc(tp.dimensiP5)}<br><strong>Asesmen:</strong> ${esc(tp.asesmen)}<br><strong>Sumber:</strong> ${esc(tp.sumber)}</td><td style="text-align:center;">${tp.jp}</td><td style="text-align:center;">${cum}</td></tr>`;
            }).join("")}
          </tbody>
        </table>
      `;
    } else if (ui.page === "kktp") {
      title = `KKTP (${ui.kktpMode.toUpperCase()}) — KELAS ${gr}`;
      const list = getGradeTps(g);
      if (ui.kktpMode === "rubrik") {
        tableHtml = `<table><thead><tr><th>Kode</th><th>TP / Bab</th><th>Baru Berkembang</th><th>Layak</th><th>Cakap</th><th>Mahir</th></tr></thead><tbody>${list.map(tp => { const k = ensureKktp(tp); return `<tr><td>${esc(tp.code)}</td><td>${esc(tp.bab)}</td><td>${esc(k.rubrik.baru)}</td><td>${esc(k.rubrik.layak)}</td><td>${esc(k.rubrik.cakap)}</td><td>${esc(k.rubrik.mahir)}</td></tr>`; }).join("")}</tbody></table>`;
      } else if (ui.kktpMode === "deskripsi") {
        tableHtml = `<table><thead><tr><th>Kode</th><th>TP / Bab</th><th>Deskripsi Kriteria</th><th>Status</th></tr></thead><tbody>${list.flatMap(tp => { const k = ensureKktp(tp); return k.deskripsi.map(d => `<tr><td>${esc(tp.code)}</td><td>${esc(tp.bab)}</td><td>${esc(d.teks)}</td><td style="text-align:center;">${d.memadai ? "Memadai" : "Belum"}</td></tr>`); }).join("")}</tbody></table>`;
      } else {
        tableHtml = `<table><thead><tr><th>Kode</th><th>TP / Bab</th><th>KKM</th><th>0-40%</th><th>41-65%</th><th>66-85%</th><th>86-100%</th></tr></thead><tbody>${list.map(tp => { const k = ensureKktp(tp); return `<tr><td>${esc(tp.code)}</td><td>${esc(tp.bab)}</td><td style="text-align:center;">${k.interval.kkm}</td><td>${esc(k.interval.b1)}</td><td>${esc(k.interval.b2)}</td><td>${esc(k.interval.b3)}</td><td>${esc(k.interval.b4)}</td></tr>`; }).join("")}</tbody></table>`;
      }
    } else if (ui.page === "prosem") {
      const sem = ui.semester;
      const months = window.SIPAK_DATA.PROSEM_MONTHS[sem];
      const { weeks, schedule } = ensureProsemStructures(g, sem);
      const list = getGradeTps(g, sem);
      title = `PROGRAM SEMESTER ${sem} (${sem === 1 ? "GANJIL" : "GENAP"}) — KELAS ${gr}`;
      tableHtml = `
        <table>
          <thead>
            <tr><th rowspan="2">Kode</th><th rowspan="2">Materi / TP</th><th rowspan="2">JP</th>${months.map(m => `<th colspan="${m.weeks}">${m.nama}</th>`).join("")}</tr>
            <tr>${months.map(m => Array.from({ length: m.weeks }, (_, i) => `<th>${i + 1}</th>`).join("")).join("")}</tr>
          </thead>
          <tbody>
            ${list.map(tp => {
              const row = schedule[tp.id] || {};
              return `<tr><td style="text-align:center;">${esc(tp.code)}</td><td>${esc(tp.bab)}</td><td style="text-align:center;">${tp.jp}</td>${months.map(m => Array.from({ length: m.weeks }, (_, i) => {
                const wkKey = `${m.key}-${i + 1}`;
                const st = weeks[wkKey] || "efektif";
                if (st !== "efektif") return `<td style="text-align:center;background:#F3E8EA;">${WEEK_STATUS_LABELS[st].short}</td>`;
                const v = Number(row[wkKey]) || 0;
                return `<td style="text-align:center;${v ? 'background:#1B365D;color:#FFFFFF;font-weight:bold;' : ''}">${v || ""}</td>`;
              }).join("")).join("")}</tr>`;
            }).join("")}
          </tbody>
        </table>
      `;
    } else {
      // Default: Prota (also used from Dashboard / Identitas)
      const s1 = getGradeTps(g, 1);
      const s2 = getGradeTps(g, 2);
      title = `PROGRAM TAHUNAN (PROTA) — KELAS ${gr}`;
      tableHtml = `
        <table>
          <thead><tr><th>No</th><th>Smt</th><th>Kode</th><th>Elemen / Subelemen</th><th>Bab &amp; Tujuan Pembelajaran</th><th>Alokasi (JP)</th></tr></thead>
          <tbody>
            ${s1.map((tp, i) => `<tr><td style="text-align:center;">${i + 1}</td><td style="text-align:center;">1</td><td style="text-align:center;">${esc(tp.code)}</td><td>${esc(getElemenById(tp.elemenId).nama)}</td><td><strong>${esc(tp.bab)}</strong><br>${esc(tp.tp)}</td><td style="text-align:center;">${tp.jp}</td></tr>`).join("")}
            <tr style="background:#FBF4E4;font-weight:bold;"><td colspan="5" style="text-align:right;">Subtotal Semester 1</td><td style="text-align:center;">${sumJp(s1)}</td></tr>
            ${s2.map((tp, i) => `<tr><td style="text-align:center;">${s1.length + i + 1}</td><td style="text-align:center;">2</td><td style="text-align:center;">${esc(tp.code)}</td><td>${esc(getElemenById(tp.elemenId).nama)}</td><td><strong>${esc(tp.bab)}</strong><br>${esc(tp.tp)}</td><td style="text-align:center;">${tp.jp}</td></tr>`).join("")}
            <tr style="background:#FBF4E4;font-weight:bold;"><td colspan="5" style="text-align:right;">Subtotal Semester 2</td><td style="text-align:center;">${sumJp(s2)}</td></tr>
            <tr style="background:#EBF0F7;font-weight:bold;"><td colspan="5" style="text-align:right;">TOTAL PROGRAM TAHUNAN</td><td style="text-align:center;">${sumJp(s1) + sumJp(s2)}</td></tr>
          </tbody>
        </table>
      `;
    }

    return { title, tableHtml };
  }

  function exportWordFallbackDoc() {
    const id = state.identity;
    const { title, tableHtml } = buildExportTableHtml();
    const cfg = window.SIAP_EXPORT ? window.SIAP_EXPORT.getLayoutConfig(state) : { paperSize: "A4", orientation: "landscape", marginMm: 12, fontFamily: "Calibri", fontSizePt: 9.5, kopLogoMode: "dinas-sekolah" };
    const sizeCss = cfg.paperSize === "F4"
      ? (cfg.orientation === "portrait" ? "21.5cm 33cm" : "33cm 21.5cm")
      : (cfg.orientation === "portrait" ? "21cm 29.7cm" : "29.7cm 21cm");
    const showDinas = cfg.kopLogoMode === "dinas-sekolah" && id.logoDinas && isSafeImgSrc(id.logoDinas);
    const showSekolah = (cfg.kopLogoMode === "dinas-sekolah" || cfg.kopLogoMode === "sekolah") && id.logoSekolah && isSafeImgSrc(id.logoSekolah);
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        @page WordSection1 { size: ${sizeCss}; margin: ${cfg.marginMm / 10}cm; mso-page-orientation: ${cfg.orientation}; }
        div.WordSection1 { page: WordSection1; }
        body { font-family: '${cfg.fontFamily}', Arial, sans-serif; font-size: ${cfg.fontSizePt}pt; color: #111; }
        .kop { text-align: center; border-bottom: 3px double #000; padding-bottom: 8px; margin-bottom: 14px; }
        .kop h2 { margin: 2px 0; font-size: 14pt; }
        .kop p { margin: 1px 0; font-size: 9.5pt; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 1px solid #333; padding: 5px 6px; vertical-align: top; font-size: 8.5pt; }
        th { background: #1B365D; color: #FFFFFF; font-weight: bold; }
        .ttd { width: 100%; border: none; margin-top: 28px; }
        .ttd td { border: none; text-align: center; width: 50%; }
      </style></head>
      <body><div class="WordSection1">
        <div class="kop">
          ${(showDinas || showSekolah) ? `<table style="border:none;margin:0;"><tr><td style="border:none;width:72px;vertical-align:middle;text-align:left;">${showDinas ? `<img src="${esc(id.logoDinas)}" width="58" height="58">` : ""}</td><td style="border:none;text-align:center;vertical-align:middle;">` : ""}
          <p><strong>${esc(id.instansi)}</strong></p>
          <p><strong>${esc(id.dinas)}</strong></p>
          <h2>${esc(id.sekolah)}</h2>
          <p>${esc(id.alamat)} ${id.npsn ? "• NPSN: " + esc(id.npsn) : ""}</p>
          ${(showDinas || showSekolah) ? `</td><td style="border:none;width:72px;vertical-align:middle;text-align:right;">${showSekolah ? `<img src="${esc(id.logoSekolah)}" width="58" height="58">` : ""}</td></tr></table>` : ""}
        </div>
        <h3 style="text-align:center;margin:8px 0 4px;">${esc(title)}</h3>
        <p style="text-align:center;margin:0 0 10px;">${esc(id.mapel)} • Kelas ${GRADE_ROMAN[ui.grade]} (Fase D) • TA ${esc(id.tahunAjaran)}</p>
        ${tableHtml}
        <table class="ttd"><tr>
          <td>Mengetahui,<br>Kepala Sekolah<br><br><br><br><u><strong>${esc(id.kepalaSekolah)}</strong></u><br>NIP. ${esc(id.nipKepsek || "-")}</td>
          <td>${esc(id.kota)}, ${esc(id.tanggalTtd)}<br>Guru Mata Pelajaran<br><br><br><br><u><strong>${esc(id.namaGuru)}</strong></u><br>NIP. ${esc(id.nipGuru || "-")}</td>
        </tr></table>
      </div></body></html>
    `;
    const fileSlug = `${ui.page}-pak-kelas-${ui.grade}`.replace(/[^a-z0-9-]/gi, "");
    downloadBlob("\ufeff" + html, `${fileSlug}.doc`, "application/msword");
    showToast("Dokumen Word (.doc) berhasil diunduh.");
  }

  async function exportWord() {
    if (blockIfPengawas("unduh Word")) return;
    const { title, tableHtml } = buildExportTableHtml();
    const fileSlug = `${ui.page}-pak-kelas-${ui.grade}.docx`.replace(/[^a-z0-9.-]/gi, "");
    if (window.SIAP_EXPORT) {
      try {
        const res = await window.SIAP_EXPORT.exportRealDocx({
          state,
          title,
          gradeRoman: GRADE_ROMAN[ui.grade],
          tableHtml,
          filename: fileSlug,
          fallbackFn: exportWordFallbackDoc
        });
        if (res.mode === "docx") showToast(`Dokumen Word asli (${fileSlug}) berhasil diunduh.`);
        return;
      } catch (err) {
        console.warn("docx.js fallback ke .doc:", err);
      }
    }
    exportWordFallbackDoc();
  }

  function exportExcelFallbackXls() {
    const id = state.identity;
    const { title, tableHtml } = buildExportTableHtml();
    const html = `
      <html xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="utf-8"><style>
        table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 10pt; }
        th, td { border: 1px solid #333; padding: 5px; vertical-align: top; }
        th { background: #1B365D; color: #FFFFFF; font-weight: bold; }
      </style></head>
      <body>
        <h3>${esc(id.sekolah)} — ${esc(title)}</h3>
        <p>${esc(id.mapel)} | Kelas ${GRADE_ROMAN[ui.grade]} | Tahun Ajaran ${esc(id.tahunAjaran)} | Guru: ${esc(id.namaGuru)}</p>
        ${tableHtml}
      </body></html>
    `;
    const fileSlug = `${ui.page}-pak-kelas-${ui.grade}`.replace(/[^a-z0-9-]/gi, "");
    downloadBlob("\ufeff" + html, `${fileSlug}.xls`, "application/vnd.ms-excel");
    showToast("Dokumen Excel (.xls) berhasil diunduh.");
  }

  function exportExcel(bundleAll = false) {
    if (blockIfPengawas("unduh Excel")) return;
    if (window.SIAP_EXPORT) {
      const res = window.SIAP_EXPORT.exportRealXlsx({
        state,
        page: ui.page,
        grade: ui.grade,
        gradeRoman: GRADE_ROMAN[ui.grade],
        semester: ui.semester,
        bundleAll,
        fallbackFn: exportExcelFallbackXls
      });
      if (res.mode === "xlsx") {
        showToast(bundleAll ? `Paket Excel Lengkap (${res.filename}) berhasil diunduh.` : `Excel asli (${res.filename}) berhasil diunduh.`);
      }
      return;
    }
    exportExcelFallbackXls();
  }

  function exportJsonBackup() {
    if (!canAccessBackup()) {
      showToast("Akses ditolak: Cadangan & Pulihkan Data hanya untuk Master Admin & Ketua MGMP.");
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const scopeSlug = isAdmin() ? "master" : `mgmp-${(currentSession.mgmpId || "lokal")}`;
    downloadBlob(JSON.stringify(state, null, 2), `backup-siap-pak-smp-${scopeSlug}-${stamp}.json`, "application/json");
    showToast(isAdmin() ? "Backup JSON Master berhasil diunduh." : "Backup JSON lokal MGMP berhasil diunduh.");
  }

  // ==================== EVENT BINDING ====================
  function bindPageEvents() {
    // Upload Word/PDF trigger buttons (CP, TP, ATP, KKTP)
    document.querySelectorAll("[data-upload-doc]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("upload dokumen")) return;
        pendingUploadTarget = btn.dataset.uploadDoc;
        const inp = document.getElementById("docUploadInput");
        if (inp) {
          inp.value = "";
          inp.click();
        }
      };
    });

    // Quick navigation links
    document.querySelectorAll("[data-goto]").forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.switchGrade) {
          ui.grade = Number(btn.dataset.switchGrade);
          syncGradeButtons();
        }
        navigate(btn.dataset.goto);
      };
    });

    // CP events
    const cpSearch = document.getElementById("cpSearchInput");
    if (cpSearch) {
      cpSearch.oninput = (e) => {
        ui.cpSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderCurrentPage();
        const el = document.getElementById("cpSearchInput");
        if (el) { el.focus(); el.setSelectionRange(pos, pos); }
      };
    }
    const cpElSel = document.getElementById("cpElemenSelect");
    if (cpElSel) cpElSel.onchange = (e) => { ui.cpElemenFilter = e.target.value; renderCurrentPage(); };
    const btnEditCp = document.getElementById("btnEditCpUmum");
    if (btnEditCp) btnEditCp.onclick = openCpUmumModal;
    document.querySelectorAll("[data-edit-sub]").forEach(btn => {
      btn.onclick = () => {
        const [elId, subId] = btn.dataset.editSub.split("|");
        openSubCpModal(elId, subId);
      };
    });

    // TP events
    const tpSearch = document.getElementById("tpSearchInput");
    if (tpSearch) {
      tpSearch.oninput = (e) => {
        ui.tpSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderCurrentPage();
        const el = document.getElementById("tpSearchInput");
        if (el) { el.focus(); el.setSelectionRange(pos, pos); }
      };
    }
    const tpSem = document.getElementById("tpSemFilter");
    if (tpSem) tpSem.onchange = (e) => { ui.tpSemesterFilter = e.target.value; renderCurrentPage(); };
    const tpEl = document.getElementById("tpElFilter");
    if (tpEl) tpEl.onchange = (e) => { ui.tpElemenFilter = e.target.value; renderCurrentPage(); };
    const btnAddTp = document.getElementById("btnAddTp") || document.getElementById("btnAddTpFromAtp");
    if (btnAddTp) btnAddTp.onclick = () => openTpModal(null);

    document.querySelectorAll("[data-edit-tp]").forEach(btn => {
      btn.onclick = () => {
        const tp = state.tpList.find(t => t.id === btn.dataset.editTp);
        if (tp) openTpModal(tp);
      };
    });

    document.querySelectorAll("[data-del-tp]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("hapus TP")) return;
        const tp = state.tpList.find(t => t.id === btn.dataset.delTp);
        if (!tp) return;
        if (!confirm(`Hapus Tujuan Pembelajaran "${tp.code} — ${tp.bab}"?`)) return;
        state.tpList = state.tpList.filter(t => t.id !== tp.id);
        delete state.kktp[tp.id];
        if (state.modulAjar) delete state.modulAjar[tp.id];
        const pKey = getProsemKey(tp.grade, tp.semester);
        if (state.prosemSchedule[pKey]) delete state.prosemSchedule[pKey][tp.id];
        saveState(`TP ${tp.code} dihapus.`);
        renderCurrentPage();
      };
    });

    // ATP reorder events
    document.querySelectorAll("[data-move-tp]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("ubah urutan ATP")) return;
        const [id, dirStr] = btn.dataset.moveTp.split("|");
        const dir = Number(dirStr);
        const tp = state.tpList.find(t => t.id === id);
        if (!tp) return;
        const semList = getGradeTps(tp.grade, tp.semester);
        const idx = semList.findIndex(x => x.id === id);
        const swapIdx = idx + dir;
        if (swapIdx < 0 || swapIdx >= semList.length) return;
        // Reassign clean orders
        const temp = semList[idx];
        semList[idx] = semList[swapIdx];
        semList[swapIdx] = temp;
        const base = tp.semester === 1 ? 1 : 100;
        semList.forEach((item, i) => { item.order = base + i; });
        saveState(`Urutan ATP ${tp.code} diperbarui.`);
        renderCurrentPage();
      };
    });

    // KKTP events
    document.querySelectorAll("[data-kktp-mode]").forEach(btn => {
      btn.onclick = () => { ui.kktpMode = btn.dataset.kktpMode; renderCurrentPage(); };
    });
    const kktpSem = document.getElementById("kktpSemFilter");
    if (kktpSem) kktpSem.onchange = (e) => { ui.kktpSemesterFilter = e.target.value; renderCurrentPage(); };
    document.querySelectorAll("[data-edit-kktp]").forEach(btn => {
      btn.onclick = () => openKktpModal(btn.dataset.editKktp);
    });
    document.querySelectorAll("[data-toggle-desk]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("ubah status KKTP")) return;
        const [tpId, idxStr] = btn.dataset.toggleDesk.split("|");
        const k = state.kktp[tpId];
        if (!k) return;
        const i = Number(idxStr);
        k.deskripsi[i].memadai = !k.deskripsi[i].memadai;
        saveState("Status kriteria KKTP diperbarui.");
        renderCurrentPage();
      };
    });

    // Prota inline JP edit
    document.querySelectorAll("[data-prota-jp]").forEach(inp => {
      inp.onchange = () => {
        if (blockIfPengawas("ubah alokasi JP")) return;
        const tp = state.tpList.find(t => t.id === inp.dataset.protaJp);
        if (!tp) return;
        tp.jp = Math.max(1, Math.min(24, Number(inp.value) || 2));
        saveState(`Alokasi ${tp.code} diubah menjadi ${tp.jp} JP.`);
        renderCurrentPage();
      };
    });

    // Prosem events
    document.querySelectorAll("[data-sem]").forEach(btn => {
      btn.onclick = () => { ui.semester = Number(btn.dataset.sem); renderCurrentPage(); };
    });
    const btnToggleCal = document.getElementById("btnToggleCalendar");
    if (btnToggleCal) btnToggleCal.onclick = () => { ui.prosemShowCalendar = !ui.prosemShowCalendar; renderCurrentPage(); };

    document.querySelectorAll("[data-toggle-week]").forEach(btn => {
      btn.onclick = () => {
        const wkKey = btn.dataset.toggleWeek;
        const { weeks, schedule } = ensureProsemStructures(ui.grade, ui.semester);
        const cur = weeks[wkKey] || "efektif";
        const next = WEEK_STATUS_ORDER[(WEEK_STATUS_ORDER.indexOf(cur) + 1) % WEEK_STATUS_ORDER.length];
        weeks[wkKey] = next;
        if (next !== "efektif") {
          Object.keys(schedule).forEach(tpId => { delete schedule[tpId][wkKey]; });
        }
        saveState(`Status pekan diubah menjadi ${WEEK_STATUS_LABELS[next].label}.`);
        renderCurrentPage();
      };
    });

    document.querySelectorAll("[data-cell-tp]").forEach(cell => {
      cell.onclick = () => {
        if (blockIfPengawas("ubah jadwal Prosem")) return;
        const tpId = cell.dataset.cellTp;
        const wkKey = cell.dataset.cellWk;
        const { schedule } = ensureProsemStructures(ui.grade, ui.semester);
        if (!schedule[tpId]) schedule[tpId] = {};
        const jpPerWeek = Number(state.identity.alokasiMinggu) || 2;
        const cur = Number(schedule[tpId][wkKey]) || 0;
        const next = cur === 0 ? jpPerWeek : cur === jpPerWeek ? 1 : 0;
        if (next === 0) delete schedule[tpId][wkKey];
        else schedule[tpId][wkKey] = next;
        saveState();
        renderCurrentPage();
      };
    });

    const btnAuto = document.getElementById("btnAutoProsem");
    if (btnAuto) {
      btnAuto.onclick = () => {
        if (blockIfPengawas("distribusi Prosem")) return;
        const key = getProsemKey(ui.grade, ui.semester);
        const { weeks } = ensureProsemStructures(ui.grade, ui.semester);
        const jpPerWeek = Number(state.identity.alokasiMinggu) || 2;
        state.prosemSchedule[key] = window.SIPAK_DATA.autoDistributeProsem(
          state.tpList, ui.grade, ui.semester, weeks, jpPerWeek
        );
        saveState(`Prosem Kelas ${GRADE_ROMAN[ui.grade]} Smt ${ui.semester} didistribusikan otomatis.`);
        renderCurrentPage();
      };
    }

    const btnClear = document.getElementById("btnClearProsem");
    if (btnClear) {
      btnClear.onclick = () => {
        if (blockIfPengawas("kosongkan Prosem")) return;
        if (!confirm(`Kosongkan seluruh jadwal Prosem Kelas ${GRADE_ROMAN[ui.grade]} Semester ${ui.semester}?`)) return;
        state.prosemSchedule[getProsemKey(ui.grade, ui.semester)] = {};
        saveState("Jadwal Prosem dikosongkan.");
        renderCurrentPage();
      };
    }

    // Identitas form
    const idForm = document.getElementById("identityForm");
    if (idForm) {
      idForm.onsubmit = (e) => {
        e.preventDefault();
        if (blockIfPengawas("simpan identitas")) return;
        const fd = new FormData(idForm);
        state.identity = {
          ...state.identity,
          instansi: fd.get("instansi").trim(),
          dinas: fd.get("dinas").trim(),
          sekolah: fd.get("sekolah").trim(),
          npsn: fd.get("npsn").trim(),
          alamat: fd.get("alamat").trim(),
          mapel: fd.get("mapel").trim(),
          tahunAjaran: fd.get("tahunAjaran").trim(),
          alokasiMinggu: Math.max(1, Number(fd.get("alokasiMinggu")) || 2),
          p5Minggu: Math.max(0, Number(fd.get("p5Minggu")) || 0),
          kepalaSekolah: fd.get("kepalaSekolah").trim(),
          nipKepsek: fd.get("nipKepsek").trim(),
          namaGuru: fd.get("namaGuru").trim(),
          nipGuru: fd.get("nipGuru").trim(),
          kota: fd.get("kota").trim(),
          tanggalTtd: fd.get("tanggalTtd").trim()
        };
        saveState("Identitas sekolah & kop surat berhasil disimpan.");
        renderCurrentPage();
      };
    }

    // Logo Aplikasi (khusus Master Admin) & Logo Sekolah (User/Guru & Master Admin)
    const btnUpAppLogo = document.getElementById("btnUploadAppLogo");
    if (btnUpAppLogo) {
      btnUpAppLogo.onclick = () => {
        if (!isAdmin()) {
          showToast("Hanya Master Admin yang dapat mengubah logo aplikasi.");
          return;
        }
        const inp = document.getElementById("appLogoInput");
        if (inp) { inp.value = ""; inp.click(); }
      };
    }
    const btnResetAppLogo = document.getElementById("btnResetAppLogo");
    if (btnResetAppLogo) {
      btnResetAppLogo.onclick = () => {
        if (!isAdmin()) {
          showToast("Hanya Master Admin yang dapat mengubah logo aplikasi.");
          return;
        }
        if (!confirm("Kembalikan logo aplikasi ke logo bawaan SIAP-PAK-SMP?")) return;
        appConfig.logoAplikasi = "";
        saveAppConfig("Logo aplikasi dikembalikan ke bawaan.");
        renderCurrentPage();
      };
    }

    const btnUpDinas = document.getElementById("btnUploadDinasLogo");
    if (btnUpDinas) {
      btnUpDinas.onclick = () => {
        if (blockIfPengawas("upload logo dinas")) return;
        const inp = document.getElementById("dinasLogoInput");
        if (inp) { inp.value = ""; inp.click(); }
      };
    }
    const btnResetDinas = document.getElementById("btnResetDinasLogo");
    if (btnResetDinas) {
      btnResetDinas.onclick = () => {
        if (blockIfPengawas("hapus logo dinas")) return;
        if (!confirm("Hapus Logo Dinas Pendidikan dari Kop Surat?")) return;
        state.identity.logoDinas = "";
        saveState("Logo Dinas berhasil dihapus.");
        renderCurrentPage();
      };
    }

    const inlineLayoutForm = document.getElementById("inlineLayoutForm");
    if (inlineLayoutForm) {
      inlineLayoutForm.onsubmit = (e) => {
        e.preventDefault();
        if (blockIfPengawas("ubah tampilan cetak")) return;
        applyLayoutFromForm(inlineLayoutForm);
        renderCurrentPage();
      };
    }

    const btnUpLogo = document.getElementById("btnUploadSchoolLogo");
    if (btnUpLogo) {
      btnUpLogo.onclick = () => {
        if (blockIfPengawas("upload logo sekolah")) return;
        const inp = document.getElementById("schoolLogoInput");
        if (inp) { inp.value = ""; inp.click(); }
      };
    }
    const btnResetLogo = document.getElementById("btnResetSchoolLogo");
    if (btnResetLogo) {
      btnResetLogo.onclick = () => {
        if (blockIfPengawas("hapus logo sekolah")) return;
        if (!confirm("Hapus logo sekolah dari Kop Surat?")) return;
        state.identity.logoSekolah = "";
        saveState("Logo sekolah berhasil dihapus.");
        renderCurrentPage();
      };
    }

    const btnUpPhoto = document.getElementById("btnUploadUserPhoto");
    if (btnUpPhoto) {
      btnUpPhoto.onclick = () => {
        const inp = document.getElementById("userPhotoInput");
        if (inp) { inp.value = ""; inp.click(); }
      };
    }
    const btnRemPhoto = document.getElementById("btnRemoveUserPhoto");
    if (btnRemPhoto) {
      btnRemPhoto.onclick = async () => {
        if (!currentSession) return;
        if (isSupaActive()) await window.SIAP_SUPA.updateProfile(currentSession.userId, { foto: "" });
        else window.SIAP_AUTH.updateUser(currentSession.userId, { foto: "" });
        currentSession = getActiveSessionObj();
        showToast("Foto pengguna dihapus.");
        renderCurrentPage();
      };
    }

    const btnBkp2 = document.getElementById("btnBackupJson2");
    if (btnBkp2) btnBkp2.onclick = exportJsonBackup;

    const btnRestore = document.getElementById("btnRestoreJson");
    if (btnRestore) btnRestore.onclick = () => {
      if (!canAccessBackup()) {
        showToast("Akses ditolak: Pulihkan Data hanya untuk Master Admin & Ketua MGMP.");
        return;
      }
      document.getElementById("jsonImportInput").click();
    };

    const btnReset = document.getElementById("btnResetDefault");
    if (btnReset) {
      btnReset.onclick = () => {
        if (!isAdmin()) {
          alert("Hanya Master Admin yang dapat mereset Master Template.");
          return;
        }
        if (!confirm("Yakin ingin mereset MASTER TEMPLATE ke bawaan Kurikulum Merdeka? Ruang kerja pribadi guru yang sudah disalin TIDAK akan tertimpa.")) return;
        activeWorkspaceId = "master";
        state = window.SIPAK_DATA.buildDefaultState();
        saveState("Master Template berhasil direset ke bawaan awal.");
        renderCurrentPage();
      };
    }

    // Master Admin: User Management events
    const btnAddUser = document.getElementById("btnAddUser");
    if (btnAddUser) btnAddUser.onclick = () => openUserModal(null);

    const btnResetUsersDemo = document.getElementById("btnResetUsersDemo");
    if (btnResetUsersDemo) {
      btnResetUsersDemo.onclick = () => {
        if (!isAdmin()) return;
        if (!confirm("Kembalikan daftar pengguna ke akun demo bawaan (admin, mgmp, guru, pengawas)?")) return;
        window.SIAP_AUTH.resetUsersToDefault();
        currentSession = window.SIAP_AUTH.getSession();
        if (!currentSession) {
          showLoginScreen();
          return;
        }
        showToast("Daftar pengguna dikembalikan ke akun demo.");
        renderCurrentPage();
      };
    }

    function isUserInAdminOrMgmpScope(u) {
      if (!u) return false;
      if (isAdmin()) return true;
      if (isMgmp() && currentSession) {
        return u.mgmpId === currentSession.mgmpId && (u.role === "user" || u.role === "pengawas" || u.id === currentSession.userId);
      }
      return false;
    }

    document.querySelectorAll("[data-reset-pwd]").forEach(btn => {
      btn.onclick = () => {
        const u = getAllUsersList().find(x => x.id === btn.dataset.resetPwd);
        if (!isUserInAdminOrMgmpScope(u)) return;
        if (currentSession && currentSession.userId === u.id && !isSupaActive()) {
          openChangeOwnPasswordModal(false);
          return;
        }
        openResetPasswordModal(u);
      };
    });

    document.querySelectorAll("[data-edit-user]").forEach(btn => {
      btn.onclick = () => {
        const u = getAllUsersList().find(x => x.id === btn.dataset.editUser);
        if (isUserInAdminOrMgmpScope(u)) openUserModal(u);
      };
    });

    document.querySelectorAll("[data-toggle-user]").forEach(btn => {
      btn.onclick = async () => {
        const u = getAllUsersList().find(x => x.id === btn.dataset.toggleUser);
        if (!isUserInAdminOrMgmpScope(u)) return;
        if (currentSession && currentSession.userId === u.id && u.aktif) {
          alert("Tidak dapat menonaktifkan akun yang sedang Anda gunakan.");
          return;
        }
        if (isSupaActive()) {
          const r = await window.SIAP_SUPA.updateProfile(u.id, { aktif: !u.aktif });
          if (!r.ok) { alert(r.message); return; }
        } else {
          window.SIAP_AUTH.updateUser(u.id, { aktif: !u.aktif });
        }
        showToast(`Status akun "${u.username}" diubah.`);
        renderCurrentPage();
      };
    });

    document.querySelectorAll("[data-del-user]").forEach(btn => {
      btn.onclick = async () => {
        const u = getAllUsersList().find(x => x.id === btn.dataset.delUser);
        if (!isUserInAdminOrMgmpScope(u)) return;
        if (isSupaActive()) {
          if (isAdmin()) {
            if (!confirm(`Hapus permanen akun "${u.username}" (${u.nama}) melalui server Supabase (Edge Function)?\n\nTindakan ini akan mencabut akses login dan tidak dapat dibatalkan.`)) return;
            const r = await window.SIAP_SUPA.deleteUserAccount(u.id);
            if (!r.ok) { alert(r.message); return; }
            showToast(r.message || `Akun "${u.username}" berhasil dihapus permanen.`);
          } else {
            if (!confirm(`Nonaktifkan akun "${u.username}" (${u.nama}) di wilayah MGMP Anda?`)) return;
            const r = await window.SIAP_SUPA.updateProfile(u.id, { aktif: false });
            if (!r.ok) { alert(r.message); return; }
            showToast(`Akun "${u.username}" dinonaktifkan.`);
          }
          renderCurrentPage();
          return;
        }
        if (!confirm(`Hapus akun "${u.username}" (${u.nama})?`)) return;
        const res = window.SIAP_AUTH.deleteUser(u.id);
        if (!res.ok) {
          alert(res.message);
          return;
        }
        showToast(`Akun "${u.username}" berhasil dihapus.`);
        renderCurrentPage();
      };
    });

    // Modul Ajar (Pembelajaran Mendalam) events
    const modulSearch = document.getElementById("modulSearchInput");
    if (modulSearch) {
      modulSearch.oninput = (e) => {
        ui.modulSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderCurrentPage();
        const el = document.getElementById("modulSearchInput");
        if (el) { el.focus(); el.setSelectionRange(pos, pos); }
      };
    }
    const modulSem = document.getElementById("modulSemFilter");
    if (modulSem) modulSem.onchange = (e) => { ui.modulSemesterFilter = e.target.value; renderCurrentPage(); };

    document.querySelectorAll("[data-open-modul]").forEach(btn => {
      btn.onclick = () => {
        const [tpId, tab] = btn.dataset.openModul.split("|");
        ui.modulTpId = tpId;
        ui.modulTab = tab || "preview";
        renderCurrentPage();
      };
    });

    const btnBackModul = document.getElementById("btnBackModulList");
    if (btnBackModul) btnBackModul.onclick = () => { ui.modulTpId = null; renderCurrentPage(); };

    document.querySelectorAll("[data-modul-tab]").forEach(btn => {
      btn.onclick = () => { ui.modulTab = btn.dataset.modulTab; renderCurrentPage(); };
    });

    const btnPrintModul = document.getElementById("btnPrintModul");
    if (btnPrintModul) btnPrintModul.onclick = () => {
      if (blockIfPengawas("cetak dokumen")) return;
      window.print();
    };

    const btnWordModul = document.getElementById("btnWordModul");
    if (btnWordModul) btnWordModul.onclick = () => exportWord();

    const triggerExportPptx = async () => {
      if (blockIfPengawas("ekspor PowerPoint")) return;
      const tp = state.tpList.find(t => t.id === ui.modulTpId);
      if (!tp || !window.SIAP_EXPORT || typeof window.SIAP_EXPORT.exportModulPptx !== "function") {
        showToast("Fitur ekspor PPT belum tersedia.");
        return;
      }
      const m = ensureModul(tp);
      try {
        showToast("Menyusun file PowerPoint (.pptx)...");
        const res = await window.SIAP_EXPORT.exportModulPptx(tp, m, state);
        if (!res.ok) {
          alert(res.message);
          return;
        }
        showToast(`PowerPoint berhasil diunduh: ${res.filename}`);
      } catch (err) {
        alert("Gagal mengekspor PPT: " + err.message);
      }
    };
    const btnPptxModul = document.getElementById("btnPptxModul");
    if (btnPptxModul) btnPptxModul.onclick = triggerExportPptx;
    const btnPptxModulInline = document.getElementById("btnPptxModulInline");
    if (btnPptxModulInline) btnPptxModulInline.onclick = triggerExportPptx;

    // Helper: baca nilai terbaru dari form editor modul agar tidak hilang saat klik tambah/hapus media
    function collectModulFormDraft(tp) {
      const formEl = document.getElementById("modulEditorForm");
      const cur = ensureModul(tp);
      if (!formEl) return cur;
      const fd = new FormData(formEl);
      const dplChecked = fd.getAll("dpl");
      const prinsipChecked = fd.getAll("prinsip");
      const videos = (cur.videos || []).map((v, idx) => {
        const tEl = formEl.querySelector(`[data-video-field="title"][data-video-idx="${idx}"]`);
        const uEl = formEl.querySelector(`[data-video-field="url"][data-video-idx="${idx}"]`);
        const nEl = formEl.querySelector(`[data-video-field="note"][data-video-idx="${idx}"]`);
        return {
          ...v,
          title: tEl ? tEl.value.trim() : v.title,
          url: uEl ? uEl.value.trim() : v.url,
          note: nEl ? nEl.value.trim() : v.note
        };
      });
      const pptSlides = (cur.pptSlides || []).map((s, idx) => {
        const tEl = formEl.querySelector(`[data-slide-field="title"][data-slide-idx="${idx}"]`);
        const bEl = formEl.querySelector(`[data-slide-field="bullets"][data-slide-idx="${idx}"]`);
        const iEl = formEl.querySelector(`[data-slide-field="imageUrl"][data-slide-idx="${idx}"]`);
        const vEl = formEl.querySelector(`[data-slide-field="videoUrl"][data-slide-idx="${idx}"]`);
        const typedImg = iEl ? iEl.value.trim() : "";
        return {
          ...s,
          title: tEl ? tEl.value.trim() : s.title,
          bullets: bEl ? bEl.value.trim() : s.bullets,
          imageUrl: typedImg ? typedImg : (String(s.imageUrl || "").startsWith("data:") ? s.imageUrl : ""),
          videoUrl: vEl ? vEl.value.trim() : s.videoUrl
        };
      });
      const pertemuan = Math.max(1, Math.min(12, Number(fd.get("pertemuan")) || cur.pertemuan));
      return {
        ...cur,
        customized: true,
        updatedAt: new Date().toISOString().slice(0, 10),
        topikKontekstual: String(fd.get("topikKontekstual") || "").trim(),
        pertemuan,
        identifikasiMurid: String(fd.get("identifikasiMurid") || "").trim(),
        analisisMateri: String(fd.get("analisisMateri") || "").trim(),
        dpl: dplChecked.length ? dplChecked : ["dpl1"],
        cpTeks: String(fd.get("cpTeks") || "").trim(),
        lintasDisiplin: String(fd.get("lintasDisiplin") || "").trim(),
        praktikPedagogis: String(fd.get("praktikPedagogis") || "").trim(),
        kemitraan: String(fd.get("kemitraan") || "").trim(),
        lingkunganBelajar: String(fd.get("lingkunganBelajar") || "").trim(),
        pemanfaatanDigital: String(fd.get("pemanfaatanDigital") || "").trim(),
        prinsipAktif: prinsipChecked.length ? prinsipChecked : ["berkesadaran", "bermakna", "menggembirakan"],
        pertanyaanPemantik: String(fd.get("pertanyaanPemantik") || "").trim(),
        kegiatanAwal: String(fd.get("kegiatanAwal") || "").trim(),
        langkahMemahami: String(fd.get("langkahMemahami") || "").trim(),
        langkahMengaplikasi: String(fd.get("langkahMengaplikasi") || "").trim(),
        langkahMerefleksi: String(fd.get("langkahMerefleksi") || "").trim(),
        kegiatanPenutup: String(fd.get("kegiatanPenutup") || "").trim(),
        asesmenAwal: String(fd.get("asesmenAwal") || "").trim(),
        asesmenProses: String(fd.get("asesmenProses") || "").trim(),
        asesmenAkhir: String(fd.get("asesmenAkhir") || "").trim(),
        pengayaanRemedial: String(fd.get("pengayaanRemedial") || "").trim(),
        lkpdRingkas: String(fd.get("lkpdRingkas") || "").trim(),
        bahanBacaan: String(fd.get("bahanBacaan") || "").trim(),
        refleksiGuru: String(fd.get("refleksiGuru") || "").trim(),
        pptTitle: String(fd.get("pptTitle") || "").trim(),
        pptLink: String(fd.get("pptLink") || "").trim(),
        pptNotes: String(fd.get("pptNotes") || "").trim(),
        videos,
        pptSlides
      };
    }

    const btnAddVideo = document.getElementById("btnAddModulVideo");
    if (btnAddVideo) {
      btnAddVideo.onclick = () => {
        if (blockIfPengawas("tambah video")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        const draft = collectModulFormDraft(tp);
        draft.videos.push({ id: "vid-" + Date.now(), title: "", url: "", note: "" });
        state.modulAjar[tp.id] = draft;
        saveState("Slot video ditambahkan.");
        renderCurrentPage();
      };
    }

    document.querySelectorAll("[data-del-video]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("hapus video")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        const idx = Number(btn.dataset.delVideo);
        const draft = collectModulFormDraft(tp);
        draft.videos.splice(idx, 1);
        state.modulAjar[tp.id] = draft;
        saveState("Video dihapus.");
        renderCurrentPage();
      };
    });

    const btnGenSlides = document.getElementById("btnGenDefaultSlides");
    if (btnGenSlides) {
      btnGenSlides.onclick = () => {
        if (blockIfPengawas("buat slide otomatis")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp || !window.SIAP_MODUL.buildDefaultSlidesForTp) return;
        const draft = collectModulFormDraft(tp);
        if (draft.pptSlides.length > 0 && !confirm("Ganti daftar slide saat ini dengan 6 slide otomatis dari isi Modul Ajar?")) return;
        draft.pptSlides = window.SIAP_MODUL.buildDefaultSlidesForTp(tp, draft, state);
        state.modulAjar[tp.id] = draft;
        saveState("6 slide otomatis berhasil dimuat.");
        renderCurrentPage();
      };
    }

    const btnAddSlide = document.getElementById("btnAddModulSlide");
    if (btnAddSlide) {
      btnAddSlide.onclick = () => {
        if (blockIfPengawas("tambah slide")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        const draft = collectModulFormDraft(tp);
        draft.pptSlides.push({
          id: "sl-" + Date.now(),
          title: `Slide ${draft.pptSlides.length + 1}`,
          bullets: "",
          imageUrl: "",
          videoUrl: ""
        });
        state.modulAjar[tp.id] = draft;
        saveState("Slide baru ditambahkan.");
        renderCurrentPage();
      };
    }

    document.querySelectorAll("[data-del-slide]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("hapus slide")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        const idx = Number(btn.dataset.delSlide);
        const draft = collectModulFormDraft(tp);
        draft.pptSlides.splice(idx, 1);
        state.modulAjar[tp.id] = draft;
        saveState("Slide dihapus.");
        renderCurrentPage();
      };
    });

    document.querySelectorAll("[data-upload-slide-img]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("upload gambar slide")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        state.modulAjar[tp.id] = collectModulFormDraft(tp);
        pendingSlideImgIdx = Number(btn.dataset.uploadSlideImg);
        const inp = document.getElementById("pptSlideImgInput");
        if (inp) inp.click();
      };
    });

    document.querySelectorAll("[data-clear-slide-img]").forEach(btn => {
      btn.onclick = () => {
        if (blockIfPengawas("hapus gambar slide")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        const idx = Number(btn.dataset.clearSlideImg);
        const draft = collectModulFormDraft(tp);
        if (draft.pptSlides[idx]) draft.pptSlides[idx].imageUrl = "";
        state.modulAjar[tp.id] = draft;
        saveState("Gambar slide dihapus.");
        renderCurrentPage();
      };
    });

    const btnRegenModul = document.getElementById("btnRegenModul");
    if (btnRegenModul) {
      btnRegenModul.onclick = () => {
        if (blockIfPengawas("buat ulang Modul Ajar")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        if (!confirm(`Buat ulang Modul Ajar "${tp.code} — ${tp.bab}" dari data CP/TP terbaru? Perubahan manual pada modul ini akan ditimpa.`)) return;
        if (!state.modulAjar) state.modulAjar = {};
        state.modulAjar[tp.id] = window.SIAP_MODUL.buildDefaultModulForTp(tp, state);
        saveState(`Modul Ajar ${tp.code} berhasil dibuat ulang.`);
        renderCurrentPage();
      };
    }

    const modulForm = document.getElementById("modulEditorForm");
    if (modulForm) {
      modulForm.onsubmit = (e) => {
        e.preventDefault();
        if (blockIfPengawas("simpan Modul Ajar")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        const draft = collectModulFormDraft(tp);
        // Validasi ringan agar hanya link http/https yang disimpan
        draft.videos = draft.videos.filter(v => v.title || v.url || v.note);
        for (const v of draft.videos) {
          if (v.url && !isSafeHttpUrl(v.url)) {
            alert(`Link video "${v.title || v.url}" harus diawali http:// atau https://`);
            return;
          }
        }
        if (draft.pptLink && !isSafeHttpUrl(draft.pptLink)) {
          alert("Link presentasi eksternal harus diawali http:// atau https://");
          return;
        }
        for (const s of draft.pptSlides) {
          if (s.videoUrl && !isSafeHttpUrl(s.videoUrl)) {
            alert(`Link video pada slide "${s.title}" harus diawali http:// atau https://`);
            return;
          }
          if (s.imageUrl && !isSafeSlideImg(s.imageUrl)) {
            alert(`Link gambar pada slide "${s.title}" harus diawali http:// atau https://`);
            return;
          }
        }
        state.modulAjar[tp.id] = draft;
        ui.modulTab = "preview";
        saveState(`Modul Ajar ${tp.code} berhasil disimpan.`);
        renderCurrentPage();
      };
    }
  }

  function syncGradeButtons() {
    document.querySelectorAll("#gradeSwitcher button").forEach(b => {
      b.classList.toggle("active", Number(b.dataset.grade) === ui.grade);
    });
  }

  // ==================== GLOBAL INIT ====================
  function init() {
    // Sidebar nav
    document.querySelectorAll("#sidebarNav .nav-item").forEach(btn => {
      btn.addEventListener("click", () => navigate(btn.dataset.page));
    });

    // Grade switcher
    document.querySelectorAll("#gradeSwitcher button").forEach(btn => {
      btn.addEventListener("click", () => {
        ui.grade = Number(btn.dataset.grade);
        ui.modulTpId = null;
        syncGradeButtons();
        renderCurrentPage();
      });
    });

    // Mobile drawer
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebarOverlay");
    document.getElementById("menuToggle").addEventListener("click", () => {
      sidebar.classList.toggle("open");
      overlay.classList.toggle("open");
    });
    overlay.addEventListener("click", () => {
      sidebar.classList.remove("open");
      overlay.classList.remove("open");
    });

    // Export dropdown
    const expBtn = document.getElementById("exportToggleBtn");
    const expMenu = document.getElementById("exportMenu");
    expBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      expMenu.classList.toggle("open");
    });
    document.addEventListener("click", () => expMenu.classList.remove("open"));

    document.getElementById("btnPrintPdf").addEventListener("click", () => {
      expMenu.classList.remove("open");
      if (blockIfPengawas("cetak / simpan PDF")) return;
      window.print();
    });
    document.getElementById("btnExportWord").addEventListener("click", () => {
      expMenu.classList.remove("open");
      exportWord();
    });
    document.getElementById("btnExportExcel").addEventListener("click", () => {
      expMenu.classList.remove("open");
      exportExcel(false);
    });
    const btnExcelAll = document.getElementById("btnExportExcelAll");
    if (btnExcelAll) {
      btnExcelAll.addEventListener("click", () => {
        expMenu.classList.remove("open");
        exportExcel(true);
      });
    }
    const btnLayoutEd = document.getElementById("btnOpenLayoutEditor");
    if (btnLayoutEd) {
      btnLayoutEd.addEventListener("click", () => {
        expMenu.classList.remove("open");
        openLayoutEditorModal();
      });
    }
    document.getElementById("btnExportJson").addEventListener("click", () => {
      expMenu.classList.remove("open");
      exportJsonBackup();
    });

    // App Logo file upload handler (Master Admin ONLY)
    const appLogoInput = document.getElementById("appLogoInput");
    if (appLogoInput) {
      appLogoInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        if (!file) return;
        if (!isAdmin()) {
          showToast("Hanya Master Admin yang dapat mengubah logo aplikasi.");
          return;
        }
        resizeImageFile(
          file,
          256,
          false,
          (dataUrl) => {
            appConfig.logoAplikasi = dataUrl;
            saveAppConfig("Logo aplikasi berhasil diperbarui.");
            renderCurrentPage();
          },
          (errMsg) => alert(errMsg)
        );
      });
    }

    // Dinas Pendidikan Logo upload handler (User/Guru & Master Admin)
    const dinasLogoInput = document.getElementById("dinasLogoInput");
    if (dinasLogoInput) {
      dinasLogoInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        if (!file || blockIfPengawas("upload logo dinas")) return;
        resizeImageFile(
          file,
          256,
          false,
          (dataUrl) => {
            state.identity.logoDinas = dataUrl;
            saveState("Logo Dinas Pendidikan berhasil diperbarui.");
            renderCurrentPage();
          },
          (errMsg) => alert(errMsg)
        );
      });
    }

    // School Logo file upload handler (User/Guru & Master Admin)
    const logoInput = document.getElementById("schoolLogoInput");
    if (logoInput) {
      logoInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        if (!file || blockIfPengawas("upload logo sekolah")) return;
        resizeImageFile(
          file,
          256,
          false,
          (dataUrl) => {
            state.identity.logoSekolah = dataUrl;
            saveState("Logo sekolah berhasil diperbarui.");
            renderCurrentPage();
          },
          (errMsg) => alert(errMsg)
        );
      });
    }

    // User Profile Photo file upload handler (per logged-in account)
    const photoInput = document.getElementById("userPhotoInput");
    if (photoInput) {
      photoInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file || !currentSession || blockIfPengawas("upload foto")) return;
        e.target.value = "";
        resizeImageFile(
          file,
          256,
          true,
          async (dataUrl) => {
            const res = isSupaActive()
              ? await window.SIAP_SUPA.updateProfile(currentSession.userId, { foto: dataUrl })
              : window.SIAP_AUTH.updateUser(currentSession.userId, { foto: dataUrl });
            if (!res.ok) {
              alert(res.message);
              return;
            }
            currentSession = getActiveSessionObj();
            showToast("Foto pengguna berhasil diperbarui.");
            renderCurrentPage();
          },
          (errMsg) => alert(errMsg)
        );
      });
    }

    // Slide illustration image upload (compressed to stay lightweight in localStorage & Supabase state_json)
    const slideImgInput = document.getElementById("pptSlideImgInput");
    if (slideImgInput) {
      slideImgInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        const idx = pendingSlideImgIdx;
        pendingSlideImgIdx = null;
        e.target.value = "";
        if (!file || idx === null || blockIfPengawas("upload gambar slide")) return;
        const tp = state.tpList.find(t => t.id === ui.modulTpId);
        if (!tp) return;
        resizeImageFile(
          file,
          560,
          false,
          (dataUrl) => {
            const m = ensureModul(tp);
            if (m && m.pptSlides[idx]) {
              m.pptSlides[idx].imageUrl = dataUrl;
              saveState(`Gambar untuk Slide #${idx + 1} berhasil diunggah.`);
              renderCurrentPage();
            }
          },
          (errMsg) => alert(errMsg)
        );
      });
    }

    // Word / PDF Upload handler
    const docInput = document.getElementById("docUploadInput");
    if (docInput) {
      docInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file || !pendingUploadTarget || blockIfPengawas("upload dokumen")) return;
        const target = pendingUploadTarget;
        e.target.value = "";
        handleDocUpload(file, target);
      });
    }

    // JSON Import (Master Admin only)
    document.getElementById("jsonImportInput").addEventListener("change", (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (!canAccessBackup()) {
        showToast("Akses ditolak: Pulihkan Data hanya untuk Master Admin & Ketua MGMP.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.tpList || !parsed.elemen || !parsed.identity) {
            throw new Error("Format file tidak sesuai.");
          }
          activeWorkspaceId = getOwnWorkspaceId();
          state = ensureStateShape(parsed);
          saveState(isAdmin() ? "Backup Master Template berhasil dipulihkan." : "Backup lokal MGMP berhasil dipulihkan.");
          renderCurrentPage();
        } catch (err) {
          alert("Gagal memulihkan backup: " + err.message);
        }
      };
      reader.readAsText(file);
    });

    // Modal close
    document.getElementById("modalCloseBtn").addEventListener("click", () => closeModal(false));
    document.getElementById("modalBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "modalBackdrop") closeModal(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal(false);
    });

    // Pengawas Read-Only & Deterrent Guards (Copy / Cut / Context Menu / PrintScreen / DevTools / Blur Shield)
    function triggerPengawasShield(msg) {
      if (!isPengawas()) return;
      const msgEl = document.getElementById("pengawasShieldMsg");
      if (msgEl && msg) msgEl.textContent = msg;
      document.body.classList.add("pengawas-blurred");
    }

    const resumeBtn = document.getElementById("btnResumePengawasView");
    if (resumeBtn) {
      resumeBtn.addEventListener("click", () => {
        document.body.classList.remove("pengawas-blurred");
      });
    }

    ["copy", "cut", "contextmenu", "dragstart", "selectstart"].forEach(evtName => {
      document.addEventListener(evtName, (e) => {
        if (!isPengawas()) return;
        e.preventDefault();
        if (evtName === "copy" || evtName === "cut" || evtName === "contextmenu") {
          showToast("Akun Pengawas hanya dapat membaca (salin/klik kanan dinonaktifkan).");
        }
      });
    });

    document.addEventListener("keydown", (e) => {
      if (!isPengawas()) return;
      const key = String(e.key || "").toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      // PrintScreen / Screenshot attempts
      if (e.key === "PrintScreen" || e.keyCode === 44) {
        e.preventDefault();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText("").catch(() => {});
        }
        triggerPengawasShield("Tangkapan layar (PrintScreen) diblokir untuk akun Pengawas. Klik tombol di bawah untuk melanjutkan membaca.");
        return;
      }
      // Snipping tool / screenshot shortcuts (Win+Shift+S, Cmd+Shift+3/4/5)
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && ["s", "3", "4", "5"].includes(key)) {
        e.preventDefault();
        triggerPengawasShield("Kombinasi tangkapan layar terdeteksi dan dibatasi pada mode Pengawas.");
        return;
      }
      // Copy / Cut / Save / Print / Select All / View Source / DevTools
      if (
        (ctrlOrMeta && ["c", "x", "p", "s", "u", "a"].includes(key)) ||
        e.key === "F12" ||
        (ctrlOrMeta && e.shiftKey && ["i", "j", "c"].includes(key))
      ) {
        e.preventDefault();
        showToast("Tindakan ini dinonaktifkan pada mode Pengawas (Hanya Baca).");
      }
    });

    window.addEventListener("blur", () => {
      if (isPengawas()) {
        triggerPengawasShield("Tampilan disembunyikan sementara saat jendela tidak aktif (perlindungan mode Pengawas).");
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (isPengawas() && document.hidden) {
        triggerPengawasShield("Tampilan disembunyikan sementara saat tab tidak aktif (perlindungan mode Pengawas).");
      }
    });

    // Login screen bindings & Self-Registration toggle
    const btnModeLogin = document.getElementById("btnModeLogin");
    const btnModeRegister = document.getElementById("btnModeRegister");
    const btnBackToLogin = document.getElementById("btnBackToLogin");
    const btnForgotPassword = document.getElementById("btnForgotPassword");
    const btnForgotBack = document.getElementById("btnForgotBack");
    if (btnModeLogin) btnModeLogin.addEventListener("click", () => setAuthScreenMode("login"));
    if (btnModeRegister) btnModeRegister.addEventListener("click", () => setAuthScreenMode("register"));
    if (btnBackToLogin) btnBackToLogin.addEventListener("click", () => setAuthScreenMode("login"));
    if (btnForgotBack) btnForgotBack.addEventListener("click", () => setAuthScreenMode("login"));
    if (btnForgotPassword) {
      btnForgotPassword.addEventListener("click", () => {
        const curUser = document.getElementById("loginUsername");
        const forgotInput = document.getElementById("forgotEmail");
        setAuthScreenMode("forgot");
        if (forgotInput) {
          forgotInput.value = curUser ? curUser.value.trim() : "";
          setTimeout(() => forgotInput.focus(), 40);
        }
      });
    }

    const forgotForm = document.getElementById("forgotForm");
    if (forgotForm) {
      forgotForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = document.getElementById("loginError");
        const resEl = document.getElementById("forgotResult");
        const identifier = document.getElementById("forgotEmail").value.trim();

        // Mode Online: Supabase Auth (kirim tautan reset resmi ke inbox email)
        if (isSupaActive()) {
          const btn = document.getElementById("forgotSubmitBtn");
          if (btn) { btn.disabled = true; btn.textContent = "Mengirim tautan..."; }
          const res = await window.SIAP_SUPA.requestPasswordReset(identifier);
          if (btn) { btn.disabled = false; btn.textContent = "Kirim Tautan Reset ke Email"; }
          if (!res.ok) {
            if (errEl) { errEl.textContent = res.message; errEl.style.display = "block"; }
            if (resEl) resEl.style.display = "none";
            return;
          }
          if (errEl) errEl.style.display = "none";
          if (resEl) {
            resEl.innerHTML = `
              <div class="forgot-res-head">
                <span class="badge badge-ok">Email Terkirim</span>
                <span class="badge badge-el-1">Supabase Auth</span>
              </div>
              <div class="forgot-note">${esc(res.message)}</div>
              <div class="forgot-cloud-hint">Klik tautan di dalam email tersebut untuk langsung membuka halaman <strong>Atur Ulang Kata Sandi Baru</strong> di aplikasi ini.</div>
            `;
            resEl.style.display = "flex";
          }
          showToast("Tautan reset kata sandi telah dikirim ke email Anda.");
          return;
        }

        // Mode Lokal: localStorage fallback (mailto request + tanda Minta reset)
        const lookup = window.SIAP_AUTH.findAccountForRecovery(identifier);
        if (!lookup.ok) {
          if (errEl) {
            errEl.textContent = lookup.message;
            errEl.style.display = "block";
          }
          if (resEl) resEl.style.display = "none";
          return;
        }
        if (errEl) errEl.style.display = "none";
        const acct = lookup.account;
        window.SIAP_AUTH.recordPasswordResetRequest(acct.id);

        const todayStr = new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });
        const toEmails = lookup.recipients.map(r => r.email).join(",");
        const subject = `[SIAP-PAK-SMP] Permintaan Reset Kata Sandi — ${acct.username} (${acct.roleLabel})`;
        const bodyLines = [
          "Yth. Master Admin / Ketua MGMP PAK SMP,",
          "",
          "Saya mengajukan reset kata sandi sementara untuk akun SIAP-PAK-SMP berikut:",
          `- Nama Lengkap     : ${acct.nama}`,
          `- Username         : ${acct.username}`,
          `- Peran            : ${acct.roleLabel}`,
          `- Email Terdaftar  : ${acct.email || "(belum diisi)"}`,
          `- Unit Tugas       : ${acct.sekolah}`,
          `- Wilayah MGMP     : ${acct.mgmpNama}`,
          `- Tanggal Ajuan    : ${todayStr}`,
          "",
          "Mohon bantuannya untuk melakukan Reset Sandi Sementara di menu Kelola Pengguna.",
          "Terima kasih."
        ];
        const bodyText = bodyLines.join("\n");
        const mailtoHref = `mailto:${encodeURIComponent(toEmails).replace(/%2C/g, ",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyText)}`;
        const hasRecipients = lookup.recipients.length > 0;
        const recipientLabel = hasRecipients
          ? lookup.recipients.map(r => `${esc(r.roleLabel)} (<code>${esc(r.email)}</code>)`).join(", ")
          : "<em>Belum ada email admin lain yang terdaftar pada browser ini</em>";

        const roleExtraNote = acct.role === "admin" && !hasRecipients
          ? `<div class="forgot-note-warn"><strong>Khusus Master Admin Tunggal:</strong> Karena tidak ada akun Admin lain di browser ini, jika benar-benar terkunci di mode lokal silakan hubungkan ke <strong>Supabase Auth / Firebase Auth</strong> untuk pemulihan berbasis tautan email resmi (atau reset data demo lokal jika hanya untuk uji coba).</div>`
          : `<div class="forgot-note">Tanda <strong>Minta reset</strong> telah dicatat untuk <strong>Kelola Pengguna</strong> di perangkat ini. Setelah Admin/Ketua MGMP menekan <em>Reset Sandi Sementara</em>, Anda wajib menggantinya saat login berikutnya.</div>`;

        if (resEl) {
          resEl.innerHTML = `
            <div class="forgot-res-head">
              <span class="badge badge-ok">Akun Ditemukan</span>
              <span class="badge ${acct.role === "admin" ? "badge-gold" : acct.role === "mgmp" ? "badge-mgmp" : acct.role === "pengawas" ? "badge-pengawas" : "badge-el-1"}">${esc(acct.roleLabel)}</span>
            </div>
            <div class="forgot-res-meta">
              <div><strong>${esc(acct.nama)}</strong> (<code>${esc(acct.username)}</code>)</div>
              <div>Email terdaftar: <code>${esc(acct.email || "belum diisi")}</code></div>
              <div>Penerima permintaan: ${recipientLabel}</div>
            </div>
            ${!acct.aktif ? `<div class="forgot-note-warn">Akun ini sedang <strong>Nonaktif</strong>. Mintalah Admin/Ketua MGMP mengaktifkan kembali akun Anda.</div>` : ""}
            ${roleExtraNote}
            <div class="forgot-res-actions">
              <a class="btn btn-sm btn-primary" href="${esc(mailtoHref)}" style="text-decoration:none;flex:1;justify-content:center;">
                Buka Email (Permintaan Reset)
              </a>
              <button type="button" class="btn btn-sm" id="btnCopyForgotReq">Salin Teks</button>
            </div>
            <div class="forgot-cloud-hint">
              Untuk <strong>tautan reset otomatis langsung ke email</strong>, aktifkan backend <strong>Supabase Auth</strong> (file <code>schema.sql</code> sudah tersedia) atau <strong>Firebase Auth</strong>.
            </div>
          `;
          resEl.style.display = "flex";
          const copyReqBtn = document.getElementById("btnCopyForgotReq");
          if (copyReqBtn) {
            copyReqBtn.onclick = () => {
              const fullText = `Kepada: ${toEmails || "(isi email Admin/MGMP)"}\nSubjek: ${subject}\n\n${bodyText}`;
              const ok = () => {
                copyReqBtn.textContent = "Tersalin!";
                showToast("Teks permintaan reset disalin.");
                setTimeout(() => { if (copyReqBtn) copyReqBtn.textContent = "Salin Teks"; }, 1800);
              };
              if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(fullText).then(ok).catch(() => { fallbackCopyText(fullText); ok(); });
              } else {
                fallbackCopyText(fullText);
                ok();
              }
            };
          }
        }
        showToast("Permintaan reset dicatat & siap dikirim melalui email.");
      });
    }

    document.querySelectorAll("#loginRoleTabs .login-role-tab").forEach(tab => {
      tab.addEventListener("click", () => setLoginRole(tab.dataset.loginRole));
    });

    const togglePwdBtn = document.getElementById("loginTogglePwd");
    const pwdInput = document.getElementById("loginPassword");
    if (togglePwdBtn && pwdInput) {
      togglePwdBtn.addEventListener("click", () => {
        pwdInput.type = pwdInput.type === "password" ? "text" : "password";
      });
    }

    const demoUserBtn = document.getElementById("btnFillDemoUser");
    if (demoUserBtn) {
      demoUserBtn.addEventListener("click", () => {
        setAuthScreenMode("login");
        setLoginRole("user");
        document.getElementById("loginUsername").value = "guru";
        document.getElementById("loginPassword").value = "guru123";
      });
    }

    const demoMgmpBtn = document.getElementById("btnFillDemoMgmp");
    if (demoMgmpBtn) {
      demoMgmpBtn.addEventListener("click", () => {
        setAuthScreenMode("login");
        setLoginRole("mgmp");
        document.getElementById("loginUsername").value = "mgmp";
        document.getElementById("loginPassword").value = "mgmp123";
      });
    }

    const demoPengawasBtn = document.getElementById("btnFillDemoPengawas");
    if (demoPengawasBtn) {
      demoPengawasBtn.addEventListener("click", () => {
        setAuthScreenMode("login");
        setLoginRole("pengawas");
        document.getElementById("loginUsername").value = "pengawas";
        document.getElementById("loginPassword").value = "pengawas123";
      });
    }

    const demoAdminBtn = document.getElementById("btnFillDemoAdmin");
    if (demoAdminBtn) {
      demoAdminBtn.addEventListener("click", () => {
        setAuthScreenMode("login");
        setLoginRole("admin");
        document.getElementById("loginUsername").value = "admin";
        document.getElementById("loginPassword").value = "admin123";
      });
    }

    const regMgmpSel = document.getElementById("regMgmp");
    const regMgmpCustom = document.getElementById("regMgmpCustom");
    if (regMgmpSel && regMgmpCustom) {
      regMgmpSel.addEventListener("change", () => {
        const isOther = regMgmpSel.value === "__other__";
        regMgmpCustom.style.display = isOther ? "block" : "none";
        regMgmpCustom.required = isOther;
        if (isOther) regMgmpCustom.focus();
      });
    }

    const registerForm = document.getElementById("registerForm");
    if (registerForm) {
      registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = document.getElementById("loginError");
        const okEl = document.getElementById("loginSuccess");
        const nama = document.getElementById("regNama").value.trim();
        const username = document.getElementById("regUsername").value.trim();
        const email = document.getElementById("regEmail").value.trim();
        const sekolah = document.getElementById("regSekolah").value.trim();
        const mgmpEl = document.getElementById("regMgmp");
        const mgmpCustomEl = document.getElementById("regMgmpCustom");
        const rawMgmp = mgmpEl ? mgmpEl.value.trim() : "";
        const mgmpNama = (rawMgmp === "__other__" && mgmpCustomEl)
          ? mgmpCustomEl.value.trim()
          : rawMgmp;
        if (!mgmpNama) {
          errEl.textContent = "Pilih atau tulis nama Wilayah / MGMP PAK SMP.";
          errEl.style.display = "block";
          return;
        }
        const password = document.getElementById("regPassword").value;
        const confirmPassword = document.getElementById("regConfirm").value;

        const regBtn = document.getElementById("regSubmitBtn");
        if (isSupaActive() && regBtn) { regBtn.disabled = true; regBtn.textContent = "Mendaftarkan..."; }
        const res = isSupaActive()
          ? await window.SIAP_SUPA.register({ username, nama, email, sekolah, mgmpNama, password, confirmPassword })
          : window.SIAP_AUTH.registerUser({ username, nama, email, sekolah, mgmpNama, password, confirmPassword });
        if (isSupaActive() && regBtn) { regBtn.disabled = false; regBtn.textContent = "Daftar Akun Baru"; }
        if (!res.ok) {
          errEl.textContent = res.message;
          errEl.style.display = "block";
          if (okEl) okEl.style.display = "none";
          return;
        }
        errEl.style.display = "none";
        registerForm.reset();
        if (regMgmpCustom) { regMgmpCustom.style.display = "none"; regMgmpCustom.required = false; }
        setAuthScreenMode("login");
        setLoginRole(res.user.role);
        document.getElementById("loginUsername").value = isSupaActive() ? res.user.email : res.user.username;
        document.getElementById("loginPassword").value = "";
        if (okEl) {
          okEl.textContent = res.message || `Pendaftaran berhasil! Silakan masuk dengan username "${res.user.username}" dan kata sandi yang baru dibuat.`;
          okEl.style.display = "block";
        }
        showToast(`Akun "${res.user.username}" berhasil didaftarkan!`);
      });
    }

    const loginForm = document.getElementById("loginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const u = document.getElementById("loginUsername").value;
        const p = document.getElementById("loginPassword").value;
        const remember = document.getElementById("loginRemember").checked;
        const errEl = document.getElementById("loginError");
        const okEl = document.getElementById("loginSuccess");
        if (okEl) okEl.style.display = "none";
        const submitBtn = document.getElementById("loginSubmitBtn");
        const prevTxt = submitBtn ? submitBtn.textContent : "";
        if (isSupaActive() && submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Memverifikasi..."; }
        const res = isSupaActive()
          ? await window.SIAP_SUPA.login(u, p, selectedLoginRole)
          : window.SIAP_AUTH.login(u, p, selectedLoginRole, remember);
        if (isSupaActive() && submitBtn) { submitBtn.disabled = false; submitBtn.textContent = prevTxt; }
        if (!res.ok) {
          errEl.textContent = res.message;
          errEl.style.display = "block";
          return;
        }
        errEl.style.display = "none";
        document.getElementById("loginPassword").value = "";
        enterApp(res.session);
        showToast(`Selamat datang, ${res.session.nama}!`);
      });
    }

    const changeOwnPwdBtn = document.getElementById("btnChangeOwnPwd");
    if (changeOwnPwdBtn) {
      changeOwnPwdBtn.addEventListener("click", () => openChangeOwnPasswordModal(false));
    }

    const logoutBtn = document.getElementById("btnLogout");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        if (isSupaActive()) await window.SIAP_SUPA.logout();
        else window.SIAP_AUTH.logout();
        currentSession = null;
        ui.page = "dashboard";
        closeModal(true);
        showLoginScreen();
        showToast("Anda telah keluar dari SIAP-PAK-SMP.");
      });
    }

    // Guard browser hash navigation (Back / Forward / manual URL change)
    window.addEventListener("hashchange", () => {
      if (hasAuthUrlCallback()) return;
      const route = parseHashRoute();
      if (!currentSession) {
        if (route && PUBLIC_AUTH_ROUTES.includes(route)) {
          setAuthScreenMode(route);
        } else {
          if (route && ROUTE_PERMISSIONS[route]) pendingRoute = route;
          showLoginScreen("login");
          if (route && ROUTE_PERMISSIONS[route]) {
            showToast("Silakan login untuk mengakses halaman tersebut.");
          }
        }
        return;
      }
      if (!route || PUBLIC_AUTH_ROUTES.includes(route)) {
        syncHashRoute(ui.page || "dashboard");
        return;
      }
      if (route !== ui.page) {
        navigate(route);
      }
    });

    // Check existing login session (Supabase Auth hybrid or localStorage fallback)
    const initialHashRoute = parseHashRoute();
    if (initialHashRoute && ROUTE_PERMISSIONS[initialHashRoute]) {
      pendingRoute = initialHashRoute;
    }
    const authScreenFallback = (initialHashRoute && PUBLIC_AUTH_ROUTES.includes(initialHashRoute))
      ? initialHashRoute
      : "login";

    if (isSupaActive()) {
      window.SIAP_SUPA.init({
        onPasswordRecovery: () => {
          openSupabaseRecoveryModal();
        },
        onSignedOut: () => {
          currentSession = null;
          pendingRoute = null;
          ui.page = "dashboard";
          closeModal(true);
          showLoginScreen("login");
          showToast("Sesi login Anda telah berakhir. Silakan masuk kembali.");
        }
      }).then((boot) => {
        if (boot.recovery) {
          showLoginScreen("login");
          openSupabaseRecoveryModal();
        } else if (boot.session) {
          enterApp(boot.session);
        } else {
          showLoginScreen(authScreenFallback);
        }
      }).catch((err) => {
        console.warn("Supabase init error:", err);
        showLoginScreen("login");
      });
    } else {
      const savedSession = window.SIAP_AUTH ? window.SIAP_AUTH.getSession() : null;
      if (savedSession) {
        enterApp(savedSession);
      } else {
        showLoginScreen(authScreenFallback);
      }
    }
  }

  init();
})();
