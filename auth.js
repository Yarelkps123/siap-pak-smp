/* ============================================================
   SIAP-PAK-SMP — Template Autentikasi Lokal (User & Master Admin)
   Catatan: Sistem ini adalah template login sisi-klien (localStorage)
   untuk kebutuhan demo, prototipe, dan penggunaan internal lokal.
   Untuk produksi multi-pengguna online, hubungkan ke backend/database.
   ============================================================ */

(function () {
  const USERS_KEY = "siap_pak_smp_users_v1";
  const SESSION_KEY = "siap_pak_smp_session_v1";
  const PENGAWAS_SEED_KEY = "siap_pak_smp_pengawas_seeded_v1";
  const MGMP_SEED_KEY = "siap_pak_smp_mgmp_seeded_v1";

  const DEFAULT_MGMP_ID = "mgmp-kapuas";
  const DEFAULT_MGMP_NAME = "MGMP PAK SMP Kab. Kapuas";

  const ROLE_LABELS = {
    admin: "Master Admin",
    mgmp: "Ketua MGMP PAK SMP",
    user: "User (Guru)",
    pengawas: "Pengawas"
  };

  function normalizeRole(role) {
    if (role === "admin") return "admin";
    if (role === "mgmp") return "mgmp";
    if (role === "pengawas") return "pengawas";
    return "user";
  }

  function slugMgmp(name) {
    const clean = String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return clean ? ("mgmp-" + clean.replace(/^mgmp-/, "")) : DEFAULT_MGMP_ID;
  }

  // Simple deterministic digest so default/stored passphrases are not saved raw
  function simpleDigest(str) {
    const input = "siap-pak-smp::" + String(str || "");
    let h1 = 0xdeadbeef ^ input.length;
    let h2 = 0x41c6ce57 ^ input.length;
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }

  function buildDefaultUsers() {
    return [
      {
        id: "u-admin-1",
        username: "admin",
        nama: "Master Administrator",
        email: "admin@siappak.sch.id",
        role: "admin", // 'admin' | 'mgmp' | 'user' | 'pengawas'
        aktif: true,
        sekolah: "Kementerian / Admin Pusat",
        mgmpId: "all",
        mgmpNama: "Semua Wilayah MGMP",
        foto: "",
        pwdHash: simpleDigest("admin123"),
        createdAt: "2026-07-13"
      },
      {
        id: "u-mgmp-1",
        username: "mgmp",
        nama: "Pnt. Daniel Hartono, M.Th.",
        email: "ketua.mgmp@siappak.sch.id",
        role: "mgmp",
        aktif: true,
        sekolah: "SMP Negeri 1 Kapuas",
        mgmpId: DEFAULT_MGMP_ID,
        mgmpNama: DEFAULT_MGMP_NAME,
        foto: "",
        pwdHash: simpleDigest("mgmp123"),
        createdAt: "2026-07-13"
      },
      {
        id: "u-guru-1",
        username: "guru",
        nama: "Maria Kristiana, S.Th.",
        email: "maria.kristiana@siappak.sch.id",
        role: "user",
        aktif: true,
        sekolah: "SMP Negeri Harapan Bangsa",
        mgmpId: DEFAULT_MGMP_ID,
        mgmpNama: DEFAULT_MGMP_NAME,
        foto: "",
        pwdHash: simpleDigest("guru123"),
        createdAt: "2026-07-13"
      },
      {
        id: "u-pengawas-1",
        username: "pengawas",
        nama: "Pdt. Yohanes Saputra, M.Pd.K.",
        email: "pengawas@siappak.sch.id",
        role: "pengawas",
        aktif: true,
        sekolah: "Dinas Pendidikan / Pengawas PAK",
        mgmpId: DEFAULT_MGMP_ID,
        mgmpNama: DEFAULT_MGMP_NAME,
        foto: "",
        pwdHash: simpleDigest("pengawas123"),
        createdAt: "2026-07-13"
      }
    ];
  }

  function hydrateUserFields(list) {
    let changed = false;
    list.forEach(u => {
      if (!u.mgmpId) {
        u.mgmpId = u.role === "admin" ? "all" : DEFAULT_MGMP_ID;
        changed = true;
      }
      if (!u.mgmpNama) {
        u.mgmpNama = u.role === "admin" ? "Semua Wilayah MGMP" : DEFAULT_MGMP_NAME;
        changed = true;
      }
    });
    return changed;
  }

  function loadUsers() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list) && list.length > 0) {
          let dirty = hydrateUserFields(list);
          // Seed default pengawas account once for existing browser storage
          if (!list.some(u => u.role === "pengawas") && !localStorage.getItem(PENGAWAS_SEED_KEY)) {
            const p = buildDefaultUsers().find(u => u.role === "pengawas");
            if (p && !list.some(u => u.username.toLowerCase() === p.username)) {
              list.push(p);
              dirty = true;
            }
            localStorage.setItem(PENGAWAS_SEED_KEY, "1");
          }
          // Seed default Ketua MGMP account once for existing browser storage
          if (!list.some(u => u.role === "mgmp") && !localStorage.getItem(MGMP_SEED_KEY)) {
            const m = buildDefaultUsers().find(u => u.role === "mgmp");
            if (m && !list.some(u => u.username.toLowerCase() === m.username)) {
              list.push(m);
              dirty = true;
            }
            localStorage.setItem(MGMP_SEED_KEY, "1");
          }
          if (dirty) saveUsers(list);
          return list;
        }
      }
    } catch (e) {
      console.warn("Gagal memuat daftar pengguna:", e);
    }
    const defaults = buildDefaultUsers();
    saveUsers(defaults);
    try {
      localStorage.setItem(PENGAWAS_SEED_KEY, "1");
      localStorage.setItem(MGMP_SEED_KEY, "1");
    } catch (e) {}
    return defaults;
  }

  function saveUsers(users) {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
    } catch (e) {
      console.warn("Gagal menyimpan daftar pengguna:", e);
    }
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const sess = JSON.parse(raw);
      const users = loadUsers();
      const user = users.find(u => u.id === sess.userId && u.aktif);
      if (!user) return null;
      return {
        userId: user.id,
        username: user.username,
        nama: user.nama,
        email: user.email,
        role: user.role,
        sekolah: user.sekolah,
        mgmpId: user.mgmpId || (user.role === "admin" ? "all" : DEFAULT_MGMP_ID),
        mgmpNama: user.mgmpNama || (user.role === "admin" ? "Semua Wilayah MGMP" : DEFAULT_MGMP_NAME),
        foto: user.foto || "",
        mustChangePassword: !!user.mustChangePassword,
        passwordUpdatedAt: user.passwordUpdatedAt || "",
        loginAt: sess.loginAt
      };
    } catch (e) {
      return null;
    }
  }

  function login(usernameOrEmail, password, expectedRole, remember) {
    const idClean = String(usernameOrEmail || "").trim().toLowerCase();
    const pwd = String(password || "");
    if (!idClean || !pwd) {
      return { ok: false, message: "Username/email dan kata sandi wajib diisi." };
    }
    const users = loadUsers();
    const found = users.find(
      u => u.username.toLowerCase() === idClean || (u.email && u.email.toLowerCase() === idClean)
    );
    if (!found) {
      return { ok: false, message: "Akun tidak ditemukan. Periksa kembali username atau email Anda." };
    }
    if (!found.aktif) {
      return { ok: false, message: "Akun ini sedang dinonaktifkan oleh Master Admin." };
    }
    if (expectedRole && found.role !== expectedRole) {
      const label = ROLE_LABELS[found.role] || "User (Guru)";
      return {
        ok: false,
        message: `Akun "${found.username}" terdaftar sebagai ${label}. Silakan pilih tab ${label}.`
      };
    }
    if (found.pwdHash !== simpleDigest(pwd)) {
      return { ok: false, message: "Kata sandi salah. Silakan coba lagi." };
    }

    const session = {
      userId: found.id,
      role: found.role,
      loginAt: new Date().toISOString()
    };
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    if (remember) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));

    return { ok: true, session: getSession() };
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  }

  function addUser({ username, nama, email, role, password, sekolah, mgmpId, mgmpNama, foto }) {
    const uClean = String(username || "").trim().toLowerCase().replace(/\s+/g, "");
    if (!uClean || !nama || !password) {
      return { ok: false, message: "Username, nama lengkap, dan kata sandi wajib diisi." };
    }
    if (uClean.length < 3) {
      return { ok: false, message: "Username minimal 3 karakter." };
    }
    if (String(password).length < 4) {
      return { ok: false, message: "Kata sandi minimal 4 karakter." };
    }
    const users = loadUsers();
    if (users.some(u => u.username.toLowerCase() === uClean)) {
      return { ok: false, message: `Username "${uClean}" sudah digunakan.` };
    }
    const emailClean = String(email || "").trim().toLowerCase();
    if (emailClean && users.some(u => u.email && u.email.toLowerCase() === emailClean)) {
      return { ok: false, message: `Email "${emailClean}" sudah terdaftar.` };
    }
    const normRole = normalizeRole(role);
    const resolvedMgmpNama = normRole === "admin"
      ? "Semua Wilayah MGMP"
      : (String(mgmpNama || "").trim() || DEFAULT_MGMP_NAME);
    const resolvedMgmpId = normRole === "admin"
      ? "all"
      : (String(mgmpId || "").trim() || slugMgmp(resolvedMgmpNama));

    const newUser = {
      id: "u-" + Date.now(),
      username: uClean,
      nama: String(nama).trim(),
      email: String(email || "").trim(),
      role: normRole,
      aktif: true,
      sekolah: String(sekolah || "").trim(),
      mgmpId: resolvedMgmpId,
      mgmpNama: resolvedMgmpNama,
      foto: foto || "",
      pwdHash: simpleDigest(password),
      mustChangePassword: false,
      passwordUpdatedAt: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString().slice(0, 10)
    };
    users.push(newUser);
    saveUsers(users);
    return { ok: true, user: newUser };
  }

  // Self-registration from Login screen: only allows 'user' or 'pengawas' (never 'admin' or 'mgmp')
  function registerUser({ username, nama, email, sekolah, mgmpNama, password, confirmPassword, role }) {
    if (password !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi tidak cocok." };
    }
    const safeRole = role === "pengawas" ? "pengawas" : "user";
    return addUser({ username, nama, email, sekolah, mgmpNama, password, role: safeRole, foto: "" });
  }

  function listMgmpUnits() {
    const users = loadUsers();
    const map = new Map();
    map.set(DEFAULT_MGMP_ID, DEFAULT_MGMP_NAME);
    users.forEach(u => {
      if (u.mgmpId && u.mgmpId !== "all") {
        map.set(u.mgmpId, u.mgmpNama || u.mgmpId);
      }
    });
    return Array.from(map.entries()).map(([id, nama]) => ({ id, nama }));
  }

  function updateUser(id, patch) {
    const users = loadUsers();
    const idx = users.findIndex(u => u.id === id);
    if (idx < 0) return { ok: false, message: "Pengguna tidak ditemukan." };
    const u = users[idx];
    if (patch.username) {
      const uClean = String(patch.username).trim().toLowerCase().replace(/\s+/g, "");
      if (users.some(x => x.id !== id && x.username.toLowerCase() === uClean)) {
        return { ok: false, message: `Username "${uClean}" sudah digunakan.` };
      }
      u.username = uClean;
    }
    if (patch.nama !== undefined) u.nama = String(patch.nama).trim();
    if (patch.email !== undefined) u.email = String(patch.email).trim();
    if (patch.role !== undefined) u.role = normalizeRole(patch.role);
    if (patch.sekolah !== undefined) u.sekolah = String(patch.sekolah).trim();
    if (patch.mgmpNama !== undefined) {
      u.mgmpNama = u.role === "admin" ? "Semua Wilayah MGMP" : (String(patch.mgmpNama).trim() || DEFAULT_MGMP_NAME);
      if (patch.mgmpId === undefined) u.mgmpId = u.role === "admin" ? "all" : slugMgmp(u.mgmpNama);
    }
    if (patch.mgmpId !== undefined) {
      u.mgmpId = u.role === "admin" ? "all" : (String(patch.mgmpId).trim() || DEFAULT_MGMP_ID);
    }
    if (patch.foto !== undefined) u.foto = String(patch.foto || "");
    if (patch.aktif !== undefined) u.aktif = !!patch.aktif;
    if (patch.password && String(patch.password).trim().length > 0) {
      u.pwdHash = simpleDigest(patch.password);
      u.passwordUpdatedAt = new Date().toISOString().slice(0, 10);
      u.mustChangePassword = patch.mustChangePassword !== undefined ? !!patch.mustChangePassword : false;
    }
    if (patch.mustChangePassword !== undefined && !patch.password) {
      u.mustChangePassword = !!patch.mustChangePassword;
    }
    saveUsers(users);
    return { ok: true, user: u };
  }

  function generateTempPassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    let out = "";
    const rand = (window.crypto && window.crypto.getRandomValues)
      ? window.crypto.getRandomValues(new Uint8Array(8))
      : Array.from({ length: 8 }, () => Math.floor(Math.random() * 256));
    for (let i = 0; i < 8; i++) out += chars[rand[i] % chars.length];
    return out;
  }

  function resetUserPassword(id) {
    const users = loadUsers();
    const idx = users.findIndex(u => u.id === id);
    if (idx < 0) return { ok: false, message: "Pengguna tidak ditemukan." };
    const tempPassword = generateTempPassword();
    users[idx].pwdHash = simpleDigest(tempPassword);
    users[idx].mustChangePassword = true;
    users[idx].resetRequestedAt = "";
    users[idx].passwordUpdatedAt = new Date().toISOString().slice(0, 10);
    saveUsers(users);
    return { ok: true, tempPassword, user: users[idx] };
  }

  function changeOwnPassword(userId, oldPassword, newPassword, confirmPassword) {
    const users = loadUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx < 0) return { ok: false, message: "Akun tidak ditemukan." };
    const u = users[idx];
    if (!oldPassword || !newPassword) {
      return { ok: false, message: "Kata sandi lama dan baru wajib diisi." };
    }
    if (u.pwdHash !== simpleDigest(oldPassword)) {
      return { ok: false, message: "Kata sandi lama tidak sesuai." };
    }
    if (String(newPassword).length < 4) {
      return { ok: false, message: "Kata sandi baru minimal 4 karakter." };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi baru tidak cocok." };
    }
    if (oldPassword === newPassword) {
      return { ok: false, message: "Kata sandi baru harus berbeda dari kata sandi sebelumnya." };
    }
    u.pwdHash = simpleDigest(newPassword);
    u.mustChangePassword = false;
    u.resetRequestedAt = "";
    u.passwordUpdatedAt = new Date().toISOString().slice(0, 10);
    saveUsers(users);
    return { ok: true, user: u };
  }

  function findAccountForRecovery(identifier) {
    const clean = String(identifier || "").trim().toLowerCase();
    if (!clean) {
      return { ok: false, message: "Masukkan email pendaftaran awal atau username akun Anda." };
    }
    const users = loadUsers();
    const found = users.find(
      u => (u.email && u.email.toLowerCase() === clean) || u.username.toLowerCase() === clean
    );
    if (!found) {
      return {
        ok: false,
        message: "Akun dengan email/username tersebut tidak ditemukan di perangkat ini. Pastikan ejaan sesuai pendaftaran awal (mode lokal menyimpan akun per browser)."
      };
    }

    // Collect authorized approver emails (never leak password hashes)
    const recipients = [];
    const addRec = (u) => {
      const em = String(u && u.email || "").trim();
      if (!em || em.toLowerCase() === String(found.email || "").trim().toLowerCase()) return;
      if (!recipients.some(r => r.email.toLowerCase() === em.toLowerCase())) {
        recipients.push({
          email: em,
          nama: u.nama,
          roleLabel: ROLE_LABELS[u.role] || u.role
        });
      }
    };

    if (found.role === "user" || found.role === "pengawas") {
      users
        .filter(u => u.aktif && u.role === "mgmp" && u.mgmpId === found.mgmpId && u.id !== found.id)
        .forEach(addRec);
      users
        .filter(u => u.aktif && u.role === "admin" && u.id !== found.id)
        .forEach(addRec);
    } else if (found.role === "mgmp") {
      users
        .filter(u => u.aktif && u.role === "admin" && u.id !== found.id)
        .forEach(addRec);
    } else if (found.role === "admin") {
      users
        .filter(u => u.aktif && u.role === "admin" && u.id !== found.id)
        .forEach(addRec);
    }

    return {
      ok: true,
      account: {
        id: found.id,
        username: found.username,
        nama: found.nama,
        email: found.email || "",
        role: found.role,
        roleLabel: ROLE_LABELS[found.role] || found.role,
        aktif: !!found.aktif,
        sekolah: found.sekolah || "-",
        mgmpId: found.mgmpId || "",
        mgmpNama: found.mgmpNama || "-",
        resetRequestedAt: found.resetRequestedAt || ""
      },
      recipients
    };
  }

  function recordPasswordResetRequest(userId) {
    const users = loadUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx < 0) return { ok: false };
    const today = new Date().toISOString().slice(0, 10);
    users[idx].resetRequestedAt = today;
    saveUsers(users);
    return { ok: true, date: today };
  }

  function deleteUser(id) {
    const users = loadUsers();
    const target = users.find(u => u.id === id);
    if (!target) return { ok: false, message: "Pengguna tidak ditemukan." };
    if (target.role === "admin") {
      const adminCount = users.filter(u => u.role === "admin" && u.aktif).length;
      if (adminCount <= 1) {
        return { ok: false, message: "Minimal harus ada 1 akun Master Admin aktif." };
      }
    }
    saveUsers(users.filter(u => u.id !== id));
    return { ok: true };
  }

  function resetUsersToDefault() {
    const defaults = buildDefaultUsers();
    saveUsers(defaults);
    return defaults;
  }

  window.SIAP_AUTH = {
    ROLE_LABELS,
    DEFAULT_MGMP_ID,
    DEFAULT_MGMP_NAME,
    loadUsers,
    listMgmpUnits,
    slugMgmp,
    getSession,
    login,
    logout,
    addUser,
    registerUser,
    updateUser,
    resetUserPassword,
    changeOwnPassword,
    findAccountForRecovery,
    recordPasswordResetRequest,
    deleteUser,
    resetUsersToDefault
  };
})();
