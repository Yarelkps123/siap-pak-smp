/* ============================================================
   SIAP-PAK-SMP — Template Autentikasi Lokal (User & Master Admin)
   Catatan: Sistem ini adalah template login sisi-klien (localStorage)
   untuk kebutuhan demo, prototipe, dan penggunaan internal lokal.
   Untuk produksi multi-pengguna online, hubungkan ke backend/database.
   ============================================================ */

(function () {
  const USERS_KEY = "siap_pak_smp_users_v1";
  const SESSION_KEY = "siap_pak_smp_session_v1";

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
        role: "admin", // 'admin' | 'user'
        aktif: true,
        sekolah: "SMP Negeri Harapan Bangsa",
        foto: "",
        pwdHash: simpleDigest("admin123"),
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
        foto: "",
        pwdHash: simpleDigest("guru123"),
        createdAt: "2026-07-13"
      }
    ];
  }

  function loadUsers() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list) && list.length > 0) return list;
      }
    } catch (e) {
      console.warn("Gagal memuat daftar pengguna:", e);
    }
    const defaults = buildDefaultUsers();
    saveUsers(defaults);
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
        foto: user.foto || "",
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
      const label = found.role === "admin" ? "Master Admin" : "User (Guru)";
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

  function addUser({ username, nama, email, role, password, sekolah, foto }) {
    const uClean = String(username || "").trim().toLowerCase().replace(/\s+/g, "");
    if (!uClean || !nama || !password) {
      return { ok: false, message: "Username, nama lengkap, dan kata sandi wajib diisi." };
    }
    const users = loadUsers();
    if (users.some(u => u.username.toLowerCase() === uClean)) {
      return { ok: false, message: `Username "${uClean}" sudah digunakan.` };
    }
    const newUser = {
      id: "u-" + Date.now(),
      username: uClean,
      nama: String(nama).trim(),
      email: String(email || "").trim(),
      role: role === "admin" ? "admin" : "user",
      aktif: true,
      sekolah: String(sekolah || "").trim(),
      foto: foto || "",
      pwdHash: simpleDigest(password),
      createdAt: new Date().toISOString().slice(0, 10)
    };
    users.push(newUser);
    saveUsers(users);
    return { ok: true, user: newUser };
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
    if (patch.role !== undefined) u.role = patch.role === "admin" ? "admin" : "user";
    if (patch.sekolah !== undefined) u.sekolah = String(patch.sekolah).trim();
    if (patch.foto !== undefined) u.foto = String(patch.foto || "");
    if (patch.aktif !== undefined) u.aktif = !!patch.aktif;
    if (patch.password && String(patch.password).trim().length > 0) {
      u.pwdHash = simpleDigest(patch.password);
    }
    saveUsers(users);
    return { ok: true, user: u };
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
    loadUsers,
    getSession,
    login,
    logout,
    addUser,
    updateUser,
    deleteUser,
    resetUsersToDefault
  };
})();
