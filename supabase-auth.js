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
  let cachedWorkspaceMeta = {}; // owner_id (or "master") -> { id, updated_at, mgmp_id, unit_tugas }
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

  // Pemeriksaan kekuatan sandi & proteksi sandi bocor (HaveIBeenPwned k-Anonymity)
  // Gratis & bekerja pada Supabase Free Plan (hanya mengirim 5 karakter awal SHA-1).
  async function checkLeakedPasswordHibp(password) {
    try {
      if (!window.crypto || !window.crypto.subtle || typeof fetch !== "function") {
        return { checked: false, leaked: false, count: 0 };
      }
      const enc = new TextEncoder().encode(String(password));
      const buf = await window.crypto.subtle.digest("SHA-1", enc);
      const hex = Array.from(new Uint8Array(buf))
        .map(b => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
      const prefix = hex.slice(0, 5);
      const suffix = hex.slice(5);

      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
      const resp = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
        method: "GET",
        signal: ctrl ? ctrl.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (!resp.ok) return { checked: false, leaked: false, count: 0 };

      const text = await resp.text();
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const parts = lines[i].split(":");
        if (parts[0] && parts[0].trim().toUpperCase() === suffix) {
          return { checked: true, leaked: true, count: parseInt(parts[1] || "1", 10) || 1 };
        }
      }
      return { checked: true, leaked: false, count: 0 };
    } catch (e) {
      // Fail-open jika jaringan sekolah memblokir API eksternal
      return { checked: false, leaked: false, count: 0 };
    }
  }

  async function validateNewPassword(password) {
    const pwd = String(password || "");
    if (pwd.length < 8) {
      return { ok: false, message: "Kata sandi minimal 8 karakter (disarankan kombinasi huruf besar, huruf kecil, angka, dan simbol)." };
    }
    if (!/[a-z]/.test(pwd) || !/[A-Z]/.test(pwd) || !/[0-9]/.test(pwd)) {
      return { ok: false, message: "Kata sandi wajib mengandung kombinasi huruf besar, huruf kecil, dan angka." };
    }
    const hibp = await checkLeakedPasswordHibp(pwd);
    if (hibp.leaked) {
      return {
        ok: false,
        message: `Kata sandi ini pernah ditemukan dalam kebocoran data publik (${hibp.count.toLocaleString("id-ID")}×). Demi keamanan, pilih kata sandi lain yang unik.`
      };
    }
    return { ok: true, hibpChecked: hibp.checked };
  }

  async function invokeFunction(name, body, requireAuth) {
    const sb = getClient();
    if (!sb) return { ok: false, message: "Supabase Auth belum dikonfigurasi." };
    const options = { body };
    if (requireAuth) {
      const { data: sessData } = await sb.auth.getSession();
      const accessToken = sessData && sessData.session ? sessData.session.access_token : "";
      if (!accessToken) {
        return { ok: false, message: "Sesi login Anda telah berakhir. Silakan masuk kembali." };
      }
      options.headers = { Authorization: `Bearer ${accessToken}` };
    }
    const { data, error } = await sb.functions.invoke(name, options);
    if (error) {
      let msg = "";
      try {
        const ctx = error.context;
        if (ctx && typeof ctx.json === "function") {
          const parsed = await ctx.json();
          if (parsed && parsed.message) msg = parsed.message;
        }
      } catch (e) {}
      return { ok: false, message: msg || translateAuthError(error) };
    }
    return data || { ok: false, message: "Respons server tidak valid." };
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

  function isRecoveryUrl() {
    const hashStr = String(window.location.hash || "");
    const searchStr = String(window.location.search || "");
    return hashStr.includes("type=recovery") || searchStr.includes("type=recovery");
  }

  function hasAuthCallbackUrl() {
    const hashStr = String(window.location.hash || "");
    const searchStr = String(window.location.search || "");
    return (
      hashStr.includes("access_token=") ||
      hashStr.includes("type=recovery") ||
      hashStr.includes("type=signup") ||
      searchStr.includes("code=") ||
      searchStr.includes("type=recovery")
    );
  }

  async function init(callbacks) {
    const sb = getClient();
    if (!sb) return { active: false, session: null, recovery: false };

    if (isRecoveryUrl()) {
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
      } else if (event === "TOKEN_REFRESHED") {
        if (supaSession && cachedSession) {
          cachedSession = { ...cachedSession, accessToken: supaSession.access_token || "" };
        }
      } else if (event === "SIGNED_OUT") {
        const hadSession = !!cachedSession;
        cachedSession = null;
        cachedUsers = [];
        recoveryMode = false;
        if (hadSession && callbacks && typeof callbacks.onSignedOut === "function") {
          callbacks.onSignedOut();
        }
      }
    });

    const { data, error } = await sb.auth.getSession();
    if (error || !data || !data.session || !data.session.user) {
      cachedSession = null;
      return { active: true, session: null, recovery: recoveryMode };
    }

    // Validasi ulang token ke server Auth (mencegah sesi basi dari user yang sudah dihapus/dicabut)
    const { data: verifiedUser, error: verifyErr } = await sb.auth.getUser(data.session.access_token);
    if (verifyErr || !verifiedUser || !verifiedUser.user) {
      await sb.auth.signOut();
      cachedSession = null;
      return { active: true, session: null, recovery: false };
    }

    const prof = await fetchProfileById(verifiedUser.user.id);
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

    // Jika login dengan username (bukan email), proses aman lewat Edge Function di server
    // sehingga tidak ada RPC publik yang membocorkan daftar email pengguna.
    if (!idClean.includes("@")) {
      const res = await invokeFunction("auth-login-email", {
        identifier: idClean,
        password: pwd,
        expectedRole: expectedRole || ""
      }, false);
      if (!res || !res.ok || !res.session) {
        return { ok: false, message: (res && res.message) || "Username atau kata sandi salah." };
      }
      const { error: setErr } = await sb.auth.setSession({
        access_token: res.session.access_token,
        refresh_token: res.session.refresh_token
      });
      if (setErr) {
        return { ok: false, message: translateAuthError(setErr) };
      }
      let prof = res.profile ? mapProfileToUser(res.profile) : null;
      if (!prof) {
        const uRes = await sb.auth.getUser();
        prof = await fetchProfileById(uRes && uRes.data && uRes.data.user ? uRes.data.user.id : null);
      }
      if (!prof || !prof.aktif) {
        await sb.auth.signOut();
        return { ok: false, message: "Akun ini sedang dinonaktifkan oleh Master Admin." };
      }
      const { data: sessData } = await sb.auth.getSession();
      cachedSession = profileToSession(prof, sessData && sessData.session);
      await refreshUsersCache();
      return { ok: true, session: cachedSession };
    }

    const email = idClean.toLowerCase();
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

  async function register({ username, nama, email, sekolah, mgmpNama, password, confirmPassword }) {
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
    if (password !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi tidak cocok." };
    }
    const pwdCheck = await validateNewPassword(password);
    if (!pwdCheck.ok) {
      return pwdCheck;
    }

    // Pendaftaran mandiri dikunci khusus 'user' (Guru). Pengawas hanya ditambahkan Admin/Ketua MGMP.
    const safeRole = "user";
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
    const cfg = getConfig();
    // Utamakan Edge Function di server (mendukung email/username + anti-enumerasi + audit log)
    const fnRes = await invokeFunction("password-reset-request", {
      identifier: clean,
      redirectTo: cfg.redirectUrl
    }, false);
    if (fnRes && fnRes.ok) {
      return { ok: true, message: fnRes.message };
    }
    // Fallback langsung hanya jika input berupa alamat email dan Edge Function belum di-deploy
    if (clean.includes("@")) {
      const { error } = await sb.auth.resetPasswordForEmail(clean.toLowerCase(), {
        redirectTo: cfg.redirectUrl
      });
      if (error) return { ok: false, message: translateAuthError(error) };
      return {
        ok: true,
        message: "Jika email tersebut terdaftar dan aktif, tautan atur ulang kata sandi telah dikirim. Periksa kotak masuk atau folder Spam."
      };
    }
    return {
      ok: false,
      message: (fnRes && fnRes.message) || "Gunakan alamat email pendaftaran awal Anda (Edge Function reset belum aktif)."
    };
  }

  async function completePasswordRecovery(newPassword, confirmPassword) {
    const sb = getClient();
    if (!sb) return { ok: false, message: "Supabase Auth belum dikonfigurasi." };
    if (newPassword !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi baru tidak cocok." };
    }
    const pwdCheck = await validateNewPassword(newPassword);
    if (!pwdCheck.ok) {
      return pwdCheck;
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
    if (newPassword !== confirmPassword) {
      return { ok: false, message: "Konfirmasi kata sandi baru tidak cocok." };
    }
    if (oldPassword === newPassword) {
      return { ok: false, message: "Kata sandi baru harus berbeda dari kata sandi sebelumnya." };
    }
    const pwdCheck = await validateNewPassword(newPassword);
    if (!pwdCheck.ok) {
      return pwdCheck;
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

    const isSelfSafeEdit =
      cachedSession &&
      cachedSession.userId === id &&
      patch.role === undefined &&
      patch.aktif === undefined &&
      patch.mgmpNama === undefined &&
      patch.username === undefined;

    if (isSelfSafeEdit) {
      const selfPatch = {};
      if (patch.nama !== undefined) selfPatch.nama_lengkap = String(patch.nama).trim();
      if (patch.sekolah !== undefined) selfPatch.unit_tugas = String(patch.sekolah).trim();
      if (patch.foto !== undefined) selfPatch.foto_url = String(patch.foto || "");
      const { error } = await sb.from("profiles").update(selfPatch).eq("id", id);
      if (error) return { ok: false, message: translateAuthError(error) };
    } else {
      // Operasi sensitif (ubah role, aktif, mgmp, atau akun pengguna lain) WAJIB lewat Edge Function
      const fnRes = await invokeFunction("admin-manage-user", {
        action: "update_user",
        targetId: id,
        patch: {
          nama: patch.nama,
          username: patch.username,
          role: patch.role,
          sekolah: patch.sekolah,
          mgmpNama: patch.mgmpNama,
          mgmpId: patch.mgmpId,
          globalScope: patch.globalScope,
          aktif: patch.aktif
        }
      }, true);
      if (!fnRes || !fnRes.ok) {
        return { ok: false, message: (fnRes && fnRes.message) || "Gagal memperbarui profil melalui server." };
      }
    }

    await refreshUsersCache();
    if (cachedSession && cachedSession.userId === id) {
      const prof = await fetchProfileById(id);
      const { data: sessData } = await sb.auth.getSession();
      if (prof) cachedSession = profileToSession(prof, sessData && sessData.session);
    }
    return { ok: true, user: cachedUsers.find(u => u.id === id) || null };
  }

  async function sendAdminResetLink(targetId) {
    const cfg = getConfig();
    const fnRes = await invokeFunction("admin-manage-user", {
      action: "send_reset_link",
      targetId,
      redirectTo: cfg.redirectUrl
    }, true);
    if (fnRes && fnRes.ok) {
      await refreshUsersCache();
    }
    return fnRes;
  }

  async function createUserAccount(payload) {
    const fnRes = await invokeFunction("admin-manage-user", {
      action: "create_user",
      payload: {
        username: payload.username,
        nama: payload.nama,
        email: payload.email,
        role: payload.role,
        sekolah: payload.sekolah,
        mgmpNama: payload.mgmpNama,
        mgmpId: payload.mgmpId,
        globalScope: payload.globalScope,
        password: payload.password
      }
    }, true);
    if (fnRes && fnRes.ok) {
      await refreshUsersCache();
    }
    return fnRes;
  }

  async function deleteUserAccount(targetId) {
    const fnRes = await invokeFunction("admin-manage-user", {
      action: "delete_user",
      targetId
    }, true);
    if (fnRes && fnRes.ok) {
      await refreshUsersCache();
    }
    return fnRes;
  }

  async function listPublicMgmpUnits() {
    const fallback = [{ id: "mgmp-kapuas", nama: "MGMP PAK SMP Kab. Kapuas" }];
    const sb = getClient();
    if (!sb) return fallback;
    try {
      const { data, error } = await sb
        .from("mgmp_units")
        .select("id, nama")
        .neq("id", "all")
        .order("nama", { ascending: true });
      if (error || !Array.isArray(data) || data.length === 0) return fallback;
      return data.filter(x => x && x.id && x.id !== "all");
    } catch (e) {
      return fallback;
    }
  }

  function isMissingStateJsonError(err) {
    const m = String((err && err.message) || err || "").toLowerCase();
    return m.includes("state_json") && (m.includes("does not exist") || m.includes("schema cache") || m.includes("could not find"));
  }

  async function refreshWorkspaceIndex() {
    const sb = getClient();
    if (!sb || !cachedSession) return { ok: false, schemaReady: true, map: cachedWorkspaceMeta };
    const { data, error } = await sb
      .from("workspaces")
      .select("id, owner_id, mgmp_id, unit_tugas, is_master, updated_at");
    if (error) {
      return { ok: false, schemaReady: !isMissingStateJsonError(error), message: translateAuthError(error), map: cachedWorkspaceMeta };
    }
    const nextMap = {};
    (data || []).forEach(row => {
      const key = row.is_master ? "master" : row.owner_id;
      if (key) {
        nextMap[key] = {
          id: row.id,
          ownerId: row.owner_id,
          mgmpId: row.mgmp_id,
          unitTugas: row.unit_tugas,
          isMaster: !!row.is_master,
          updatedAt: row.updated_at || ""
        };
      }
    });
    cachedWorkspaceMeta = nextMap;
    return { ok: true, schemaReady: true, map: cachedWorkspaceMeta };
  }

  function hasCloudWorkspace(key) {
    return !!cachedWorkspaceMeta[key];
  }

  function getCloudWorkspaceMeta(key) {
    return cachedWorkspaceMeta[key] || null;
  }

  async function fetchCloudWorkspace(ownerKey) {
    const sb = getClient();
    if (!sb || !cachedSession) return { ok: false, schemaReady: true, data: null };
    const isMaster = ownerKey === "master";
    let q = sb.from("workspaces").select("id, owner_id, is_master, state_json, updated_at");
    q = isMaster ? q.eq("is_master", true) : q.eq("owner_id", ownerKey).eq("is_master", false);
    const { data, error } = await q.maybeSingle();
    if (error) {
      if (isMissingStateJsonError(error)) {
        return { ok: false, schemaReady: false, message: "Kolom state_json belum tersedia. Jalankan supabase-workspace-sync.sql di SQL Editor Supabase." };
      }
      return { ok: false, schemaReady: true, message: translateAuthError(error) };
    }
    if (!data) return { ok: true, schemaReady: true, data: null, updatedAt: "" };
    cachedWorkspaceMeta[isMaster ? "master" : data.owner_id] = {
      id: data.id,
      ownerId: data.owner_id,
      isMaster: !!data.is_master,
      updatedAt: data.updated_at || ""
    };
    return { ok: true, schemaReady: true, data: data.state_json || null, updatedAt: data.updated_at || "" };
  }

  async function saveCloudWorkspace(isMaster, stateObj) {
    const sb = getClient();
    if (!sb || !cachedSession) return { ok: false, schemaReady: true, message: "Tidak ada sesi login online." };
    // Double safety guard: Pengawas dilarang menulis ke cloud (server RLS juga memblokir)
    if (cachedSession.role === "pengawas") {
      return { ok: false, schemaReady: true, message: "Akses ditolak: Akun Pengawas hanya dapat membaca." };
    }
    if (isMaster && cachedSession.role !== "admin") {
      return { ok: false, schemaReady: true, message: "Hanya Master Admin yang dapat mengubah Master Template." };
    }
    if (!isMaster && !["user", "mgmp"].includes(cachedSession.role)) {
      return { ok: false, schemaReady: true, message: "Hanya pemilik akun yang dapat menyimpan ruang kerja pribadi." };
    }

    const idObj = (stateObj && stateObj.identity) || {};
    const layoutObj = (stateObj && stateObj.layout) || {};
    const cleanRow = {
      owner_id: cachedSession.userId,
      mgmp_id: isMaster ? null : (cachedSession.mgmpId && cachedSession.mgmpId !== "all" ? cachedSession.mgmpId : "mgmp-kapuas"),
      unit_tugas: String(idObj.sekolah || cachedSession.sekolah || "").trim(),
      is_master: !!isMaster,
      sekolah: String(idObj.sekolah || cachedSession.sekolah || "SMP").trim(),
      instansi: String(idObj.instansi || "PEMERINTAH KABUPATEN / KOTA"),
      dinas: String(idObj.dinas || "DINAS PENDIDIKAN DAN KEBUDAYAAN"),
      npsn: idObj.npsn && String(idObj.npsn).trim().length === 8 ? String(idObj.npsn).trim() : null,
      alamat: idObj.alamat || "",
      tahun_ajaran: idObj.tahunAjaran || "2026/2027",
      mapel: idObj.mapel || "Pendidikan Agama Kristen dan Budi Pekerti",
      alokasi_jp_minggu: Number(idObj.alokasiMinggu) || 2,
      p5_jp_minggu: Number(idObj.p5Minggu) || 1,
      kkm_default: Number(idObj.kkmDefault) || 75,
      kepala_sekolah: idObj.kepalaSekolah || "",
      nip_kepsek: idObj.nipKepsek || "",
      nama_guru: idObj.namaGuru || cachedSession.nama || "",
      nip_guru: idObj.nipGuru || "",
      kota: idObj.kota || "",
      tanggal_ttd: idObj.tanggalTtd || "",
      paper_size: layoutObj.paperSize === "F4" ? "F4" : "A4",
      orientation: layoutObj.orientation === "portrait" ? "portrait" : "landscape",
      margin_mm: Number(layoutObj.marginMm) || 12,
      font_family: layoutObj.fontFamily || "Calibri",
      font_size_pt: Number(layoutObj.fontSizePt) || 9.5,
      kop_logo_mode: ["dinas-sekolah", "sekolah", "none"].includes(layoutObj.kopLogoMode) ? layoutObj.kopLogoMode : "dinas-sekolah",
      state_json: stateObj
    };

    const existing = cachedWorkspaceMeta[isMaster ? "master" : cachedSession.userId];
    let resp;
    if (existing && existing.id) {
      resp = await sb.from("workspaces").update(cleanRow).eq("id", existing.id).select("id, updated_at").single();
    } else {
      // Cari dulu bila baris sudah pernah dibuat dari perangkat lain
      let findQ = sb.from("workspaces").select("id");
      findQ = isMaster ? findQ.eq("is_master", true) : findQ.eq("owner_id", cachedSession.userId).eq("is_master", false);
      const found = await findQ.maybeSingle();
      if (found.error) {
        if (isMissingStateJsonError(found.error)) {
          return { ok: false, schemaReady: false, message: "Kolom state_json belum tersedia. Jalankan supabase-workspace-sync.sql di SQL Editor Supabase." };
        }
        return { ok: false, schemaReady: true, message: translateAuthError(found.error) };
      }
      if (found.data && found.data.id) {
        resp = await sb.from("workspaces").update(cleanRow).eq("id", found.data.id).select("id, updated_at").single();
      } else {
        resp = await sb.from("workspaces").insert(cleanRow).select("id, updated_at").single();
      }
    }

    if (resp.error) {
      if (isMissingStateJsonError(resp.error)) {
        return { ok: false, schemaReady: false, message: "Kolom state_json belum tersedia. Jalankan supabase-workspace-sync.sql di SQL Editor Supabase." };
      }
      return { ok: false, schemaReady: true, message: translateAuthError(resp.error) };
    }

    const key = isMaster ? "master" : cachedSession.userId;
    cachedWorkspaceMeta[key] = {
      id: resp.data.id,
      ownerId: isMaster ? null : cachedSession.userId,
      isMaster: !!isMaster,
      updatedAt: resp.data.updated_at || new Date().toISOString()
    };
    return { ok: true, schemaReady: true, updatedAt: cachedWorkspaceMeta[key].updatedAt };
  }

  async function logout() {
    const sb = getClient();
    cachedSession = null;
    cachedUsers = [];
    cachedWorkspaceMeta = {};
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
    validateNewPassword,
    updateProfile,
    sendAdminResetLink,
    createUserAccount,
    deleteUserAccount,
    refreshUsersCache,
    listPublicMgmpUnits,
    refreshWorkspaceIndex,
    hasCloudWorkspace,
    getCloudWorkspaceMeta,
    fetchCloudWorkspace,
    saveCloudWorkspace,
    getCachedUsers,
    getSession,
    logout,
    isRecoveryMode: () => recoveryMode,
    isRecoveryUrl,
    hasAuthCallbackUrl
  };
})();
