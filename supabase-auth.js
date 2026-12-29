/* ============================================================
   SIAP-PAK-SMP — Integrasi Supabase Auth (Mode Hybrid)
   ------------------------------------------------------------
   Aktif otomatis apabila window.SIAP_SUPABASE_CONFIG memiliki
   `url` (https://...) dan `anonKey` yang valid.
   Selama belum diisi, aplikasi tetap berjalan normal memakai
   auth.js (localStorage).
   ============================================================ */

(function () {
  let client = null;
  let cachedSession = null;
  let cachedUsers = [];
  let recoveryMode = false;

  function getConfig() {
    const cfg = window.SIAP_SUPABASE_CONFIG || {};
    const url = String(cfg.url || "").trim().replace(/\/+$/, "");
    const anonKey = String(cfg.anonKey || "").trim();
    const redirectUrl = String(cfg.redirectUrl || "").trim() || (window.location.origin + window.location.pathname);
    return { enabled: cfg.enabled !== false, url, anonKey, redirectUrl };
  }

  function isConfigured() {
    const cfg = getConfig();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(cfg.url) && !/^https:\/\/.+/i.test(cfg.url)) {
      return false;
    }
    return cfg.url.length > 10 && cfg.anonKey.length > 20;
  }

  function isActive() {
    return isConfigured() && !!window.supabase && typeof window.supabase.createClient === "function";
  }

  function getClient() {
    if (!isActive()) return null;
    if (!client) {
      const cfg = getConfig();
      client = window.supabase.createClient(cfg.url, cfg.anonKey, {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true
        }
      });
    }
    return client;
  }

  function getRoleLabel(role) {
    return (window.SIAP_AUTH && window.SIAP_AUTH.ROLE_LABELS[role]) || "User (Guru)";
  }

  function mapProfileToUser(p) {
    const mgmpNama = (p.mgmp_units && p.mgmp_units.nama)
      ? p.mgmp_units.nama
      : (p.role === "admin" ? "Semua Wilayah MGMP" : (p.mgmp_id || "MGMP PAK SMP Kab. Kapuas"));
    return {
      id: p.id,
      username: p.username || (p.email ? p.email.split("@")[0] : "user"),
      nama: p.nama_lengkap || p.username || p.email || "Pengguna",
      email: p.email || "",
      role: p.role || "user",
      aktif: p.aktif !== false,
      sekolah: p.unit_tugas || "",
      mgmpId: p.mgmp_id || (p.role === "admin" ? "all" : "mgmp-kapuas"),
      mgmpNama: mgmpNama,
      foto: p.foto_url || "",
      mustChangePassword: !!p.must_change_password,
      passwordUpdatedAt: p.password_updated_at || "",
      resetRequestedAt: p.reset_requested_at || "",
      createdAt: p.created_at ? String(p.created_at).slice(0, 10) : ""
    };
  }

  function profileToSession(userObj, supaSession) {
    if (!userObj) return null;
    return {
      userId: userObj.id,
      username: userObj.username,
      nama: userObj.nama,
      email: userObj.email,
      role: userObj.role,
      sekolah: userObj.sekolah,
      mgmpId: userObj.mgmpId,
      mgmpNama: userObj.mgmpNama,
      foto: userObj.foto || "",
      mustChangePassword: !!userObj.mustChangePassword,
      passwordUpdatedAt: userObj.passwordUpdatedAt || "",
      loginAt: new Date().toISOString(),
      provider: "supabase",
      accessToken: supaSession ? supaSession.access_token : ""
    };
  }

  function translateAuthError(err) {
    const msg = String((err && err.message) || err || "");
    const low = msg.toLowerCase();
    if (low.includes("invalid login credentials")) return "Email/username atau kata sandi salah.";
    if (low.includes("email not confirmed")) return "Email Anda belum dikonfirmasi. Silakan cek kotak masuk atau folder spam email Anda.";
    if (low.includes("user already registered") || low.includes("already been registered")) return "Email ini sudah terdaftar. Silakan masuk atau gunakan tombol Lupa kata sandi.";
    if (low.includes("password should be at least")) return "Kata sandi minimal 6 karakter.";
    if (low.includes("rate limit") || low.includes("too many requests")) return "Terlalu banyak percobaan dalam waktu singkat. Tunggu sebentar lalu coba lagi.";
    if (low.includes("unable to validate email") || low.includes("invalid email")) return "Format alamat email tidak valid.";
    return msg || "Terjadi kesalahan saat menghubungi server Supabase Auth.";
  }

  async function resolveEmail(identifier) {
    const clean = String(identifier || "").trim();
    if (!clean) return "";
    if (clean.includes("@")) return clean.toLowerCase();
    const sb = getClient();
    if (!sb) return "";
    const { data, error } = await sb.rpc("resolve_email_by_username", { p_username: clean });
    if (error || !data) return "";
    return String(data).trim().toLowerCase();
  }

  async function fetchProfileById(userId) {
    const sb = getClient();
    if (!sb || !userId) return null;
    const { data, error } = await sb
      .from("profiles")
      .select("*, mgmp_units(nama)")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      console.warn("Gagal memuat profil Supabase:", error);
      return null;
    }
    return data ? mapProfileToUser(data) : null;
  }

  async function refreshUsersCache() {
    const sb = getClient();
    if (!sb) return [];
    const { data, error } = await sb
      .from("profiles")
      .select("*, mgmp_units(nama)")
      .order("created_at", { ascending: true });
    if (error) {
      console.warn("Gagal memuat daftar profil Supabase:", error);
      return cachedUsers;
    }
    cachedUsers = (data || []).map(mapProfileToUser);
    return cachedUsers;
  }

  function getCachedUsers() {
    return cachedUsers;
  }

  function getSession() {
    return cachedSession;
  }

  async function init(callbacks) {
    const sb = getClient();
    if (!sb) return { active: false, session: null, recovery: false };

    const hashStr = String(window.location.hash || "");
    const searchStr = String(window.location.search || "");
    if (hashStr.includes("type=recovery") || searchStr.includes("type=recovery")) {
      recoveryMode = true;
    }

    sb.auth.onAuthStateChange(async (event, supaSession) => {
      if (event === "PASSWORD_RECOVERY") {
        recoveryMode = true;
        if (supaSession && supaSession.user) {
          const prof = await fetchProfileById(supaSession.user.id);
          if (prof) {
            cachedSession = profileToSession(prof, supaSession);
            await refreshUsersCache();
          }
        }
        if (callbacks && typeof callbacks.onPasswordRecovery === "function") {
          callbacks.onPasswordRecovery(cachedSession);
        }
      } else if (event === "SIGNED_OUT") {
        cachedSession = null;
        cachedUsers = [];
        recoveryMode = false;
      }
    });

    const { data, error } = await sb.auth.getSession();
    if (error || !data || !data.session || !data.session.user) {
      cachedSession = null;
      return { active: true, session: null, recovery: recoveryMode };
    }

    const prof = await fetchProfileById(data.session.user.id);
    if (!prof || !prof.aktif) {
      await sb.auth.signOut();
      cachedSession = null;
      return { active: true, session: null, recovery: false };
    }

    cachedSession = profileToSession(prof, data.session);
    await refreshUsersCache();
    return { active: true, session: cachedSession, recovery: recoveryMode };
  }

  async function login(usernameOrEmail, password, expectedRole) {
    const sb = getClient();
    if (!sb) return { ok: false, message: "Supabase Auth belum dikonfigurasi." };
    const idClean = String(usernameOrEmail || "").trim();
    const pwd = String(password || "");
    if (!idClean || !pwd) {
      return { ok: false, message: "Username/email dan kata sandi wajib diisi." };
    }

    const email = await resolveEmail(idClean);
    if (!email) {
      return { ok: false, message: "Akun tidak ditemukan. Periksa kembali email atau username Anda." };
    }

    const { data, error } = await sb.auth.signInWithPassword({ email, password: pwd });
    if (error || !data || !data.session || !data.user) {
      return { ok: false, message: translateAuthError(error) };
    }

    const prof = await fetchProfileById(data.user.id);
    if (!prof) {
      await sb.auth.signOut();
      return { ok: false, message: "Profil pengguna belum tersedia di database Supabase. Pastikan trigger supabase-auth-setup.sql sudah dijalankan." };
    }
    if (!prof.aktif) {
      await sb.auth.signOut();
      return { ok: false, message: "Akun ini sedang dinonaktifkan oleh Master Admin." };
    }
    if (expectedRole && prof.role !== expectedRole) {
      await sb.auth.signOut();
      const label = getRoleLabel(prof.role);
      return {
        ok: false,
        message: `Akun "${prof.username}" terdaftar sebagai ${label}. Silakan pilih tab ${label}.`
      };
    }

    cachedSession = profileToSession(prof, data.session);
    await refreshUsersCache();
    return { ok: true, session: cachedSession };
  }

  async function register({ username, nama, email, sekolah, mgmpNama, password, confirmPassword, role }) {
    const sb = getClient();
    if (!sb) return { ok: false, message: "Supabase Auth belum dikonfigurasi." };
    const emailClean = String(email || "").trim().toLowerCase();
    const uClean = String(username || "").trim().toLowerCase().replace(/\s+/g, "");
    const namaClean = String(nama || "").trim();

    if (!namaClean || !uClean || !emailClean || !password) {
      return { ok: false, message: "Nama lengkap, username, email aktif, dan kata sandi wajib diisi." };
    }
    if (!emailClean.includes("@")) {
      return { ok: false, message: "Masukkan alamat email yang valid agar bisa digunakan untuk reset kata sandi." };
    }
    if (uClean.length < 3) {
      return { ok: false, message: "Username minimal 3 karakter." };
    }
    if (String(password).length < 6) {
      return { ok: false, message: "Kata sandi minimal 6 karakter." };
    }
    if (password !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi tidak cocok." };
    }

    const safeRole = role === "pengawas" ? "pengawas" : "user";
    const cfg = getConfig();
    const { data, error } = await sb.auth.signUp({
      email: emailClean,
      password: String(password),
      options: {
        emailRedirectTo: cfg.redirectUrl,
        data: {
          username: uClean,
          nama: namaClean,
          role: safeRole,
          sekolah: String(sekolah || "").trim(),
          mgmp_nama: String(mgmpNama || "").trim() || "MGMP PAK SMP Kab. Kapuas"
        }
      }
    });
    if (error) return { ok: false, message: translateAuthError(error) };

    const needsConfirm = !(data && data.session);
    return {
      ok: true,
      needsConfirm,
      user: { username: uClean, email: emailClean, role: safeRole },
      message: needsConfirm
        ? `Pendaftaran berhasil! Tautan konfirmasi telah dikirim ke ${emailClean}. Silakan konfirmasi email Anda lalu masuk.`
        : `Pendaftaran berhasil! Anda dapat langsung masuk dengan email ${emailClean}.`
    };
  }

  async function requestPasswordReset(emailOrUsername) {
    const sb = getClient();
    if (!sb) return { ok: false, message: "Supabase Auth belum dikonfigurasi." };
    const clean = String(emailOrUsername || "").trim();
    if (!clean) {
      return { ok: false, message: "Masukkan email pendaftaran awal atau username akun Anda." };
    }
    const email = await resolveEmail(clean);
    if (!email) {
      return {
        ok: false,
        message: "Masukkan alamat email pendaftaran awal yang valid (atau username yang aktif)."
      };
    }
    const cfg = getConfig();
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: cfg.redirectUrl
    });
    if (error) return { ok: false, message: translateAuthError(error) };
    return {
      ok: true,
      email,
      message: `Tautan atur ulang kata sandi telah dikirim ke ${email}. Silakan periksa kotak masuk atau folder Spam.`
    };
  }

  async function completePasswordRecovery(newPassword, confirmPassword) {
    const sb = getClient();
    if (!sb) return { ok: false, message: "Supabase Auth belum dikonfigurasi." };
    if (!newPassword || String(newPassword).length < 6) {
      return { ok: false, message: "Kata sandi baru minimal 6 karakter." };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi baru tidak cocok." };
    }
    const { data, error } = await sb.auth.updateUser({ password: String(newPassword) });
    if (error) return { ok: false, message: translateAuthError(error) };

    const userId = data && data.user ? data.user.id : (cachedSession ? cachedSession.userId : null);
    if (userId) {
      await sb.from("profiles").update({
        must_change_password: false,
        reset_requested_at: null,
        password_updated_at: new Date().toISOString().slice(0, 10)
      }).eq("id", userId);
      const prof = await fetchProfileById(userId);
      const { data: sessData } = await sb.auth.getSession();
      if (prof) cachedSession = profileToSession(prof, sessData && sessData.session);
    }
    recoveryMode = false;
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      }
    } catch (e) {}
    return { ok: true, session: cachedSession };
  }

  async function changeOwnPassword(oldPassword, newPassword, confirmPassword) {
    const sb = getClient();
    if (!sb || !cachedSession) return { ok: false, message: "Sesi login tidak ditemukan." };
    if (!oldPassword || !newPassword) {
      return { ok: false, message: "Kata sandi lama dan baru wajib diisi." };
    }
    if (String(newPassword).length < 6) {
      return { ok: false, message: "Kata sandi baru minimal 6 karakter." };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi baru tidak cocok." };
    }
    if (oldPassword === newPassword) {
      return { ok: false, message: "Kata sandi baru harus berbeda dari kata sandi sebelumnya." };
    }

    // Verifikasi kata sandi lama sebelum mengganti
    const { error: checkErr } = await sb.auth.signInWithPassword({
      email: cachedSession.email,
      password: String(oldPassword)
    });
    if (checkErr) {
      return { ok: false, message: "Kata sandi lama tidak sesuai." };
    }

    const { error } = await sb.auth.updateUser({ password: String(newPassword) });
    if (error) return { ok: false, message: translateAuthError(error) };

    await sb.from("profiles").update({
      must_change_password: false,
      reset_requested_at: null,
      password_updated_at: new Date().toISOString().slice(0, 10)
    }).eq("id", cachedSession.userId);
    const prof = await fetchProfileById(cachedSession.userId);
    const { data: sessData } = await sb.auth.getSession();
    if (prof) cachedSession = profileToSession(prof, sessData && sessData.session);
    return { ok: true, session: cachedSession };
  }

  async function updateProfile(id, patch) {
    const sb = getClient();
    if (!sb) return { ok: false, message: "Supabase Auth belum dikonfigurasi." };
    const dbPatch = {};
    if (patch.nama !== undefined) dbPatch.nama_lengkap = String(patch.nama).trim();
    if (patch.username !== undefined) dbPatch.username = String(patch.username).trim().toLowerCase().replace(/\s+/g, "");
    if (patch.role !== undefined) dbPatch.role = patch.role;
    if (patch.sekolah !== undefined) dbPatch.unit_tugas = String(patch.sekolah).trim();
    if (patch.foto !== undefined) dbPatch.foto_url = String(patch.foto || "");
    if (patch.aktif !== undefined) dbPatch.aktif = !!patch.aktif;
    if (patch.mgmpNama !== undefined && patch.role !== "admin") {
      const slug = (window.SIAP_AUTH && window.SIAP_AUTH.slugMgmp)
        ? window.SIAP_AUTH.slugMgmp(patch.mgmpNama)
        : "mgmp-kapuas";
      await sb.from("mgmp_units").upsert({ id: slug, nama: String(patch.mgmpNama).trim() });
      dbPatch.mgmp_id = slug;
    } else if (patch.role === "admin") {
      dbPatch.mgmp_id = "all";
    }

    const { error } = await sb.from("profiles").update(dbPatch).eq("id", id);
    if (error) return { ok: false, message: translateAuthError(error) };

    await refreshUsersCache();
    if (cachedSession && cachedSession.userId === id) {
      const prof = await fetchProfileById(id);
      const { data: sessData } = await sb.auth.getSession();
      if (prof) cachedSession = profileToSession(prof, sessData && sessData.session);
    }
    return { ok: true, user: cachedUsers.find(u => u.id === id) || null };
  }

  async function logout() {
    const sb = getClient();
    cachedSession = null;
    cachedUsers = [];
    recoveryMode = false;
    if (sb) {
      try { await sb.auth.signOut(); } catch (e) {}
    }
  }

  window.SIAP_SUPA = {
    isConfigured,
    isActive,
    getConfig,
    getClient,
    init,
    login,
    register,
    requestPasswordReset,
    completePasswordRecovery,
    changeOwnPassword,
    updateProfile,
    refreshUsersCache,
    getCachedUsers,
    getSession,
    logout,
    isRecoveryMode: () => recoveryMode
  };
})();
