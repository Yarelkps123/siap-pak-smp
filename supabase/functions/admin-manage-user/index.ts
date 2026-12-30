// Edge Function: admin-manage-user (Self-contained / Single-file)
// Seluruh operasi sensitif manajemen akun (ubah peran, aktif/nonaktif,
// pindah wilayah MGMP, kirim email reset atas nama admin/MGMP, hapus akun)
// dijalankan EKSKLUSIF di server dengan verifikasi JWT & audit log.
// Saat deploy via Dashboard Supabase: BIARKAN "Verify JWT" AKTIF untuk fungsi ini.

import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://yarelkps123.github.io",
  "http://localhost:8765",
  "http://127.0.0.1:8765"
];

function getAllowedOrigins(): string[] {
  const extra = (Deno.env.get("ALLOWED_ORIGINS") || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]));
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = (req.headers.get("origin") || "").replace(/\/+$/, "");
  const allowed = getAllowedOrigins();
  const matchedOrigin = allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": matchedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}

function jsonResponse(req: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function resolveSafeRedirectUrl(requested?: string): string {
  const fallback = Deno.env.get("PUBLIC_APP_URL") || "https://yarelkps123.github.io/siap-pak-smp/";
  if (!requested) return fallback;
  try {
    const parsed = new URL(requested);
    const allowed = getAllowedOrigins();
    if (allowed.includes(parsed.origin)) {
      return parsed.origin + parsed.pathname;
    }
  } catch {
    // fallback below
  }
  return fallback;
}

const VALID_ROLES = new Set(["admin", "mgmp", "user", "pengawas"]);

function slugMgmp(name: string): string {
  const clean = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!clean || clean === "all") return "mgmp-kapuas";
  return clean.startsWith("mgmp-") ? clean : `mgmp-${clean}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { ok: false, message: "Metode tidak diizinkan." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return jsonResponse(req, { ok: false, message: "Autentikasi diperlukan." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    // Verify JWT authoritatively on server (never trust client-sent role/user_metadata)
    const { data: userRes, error: userErr } = await adminClient.auth.getUser(token);
    if (userErr || !userRes?.user) {
      return jsonResponse(req, { ok: false, message: "Sesi tidak valid atau kedaluwarsa." }, 401);
    }

    const { data: actor } = await adminClient
      .from("profiles")
      .select("id, role, mgmp_id, aktif")
      .eq("id", userRes.user.id)
      .maybeSingle();

    if (!actor || !actor.aktif || !["admin", "mgmp"].includes(actor.role)) {
      return jsonResponse(req, { ok: false, message: "Akses ditolak: Anda tidak memiliki izin manajemen akun." }, 403);
    }

    const body = await req.json();
    const action = String(body?.action || "").trim();
    const targetId = String(body?.targetId || "").trim();
    if (!action || !targetId) {
      return jsonResponse(req, { ok: false, message: "Parameter action dan targetId wajib diisi." }, 400);
    }

    const { data: target } = await adminClient
      .from("profiles")
      .select("id, username, email, role, mgmp_id, aktif")
      .eq("id", targetId)
      .maybeSingle();

    if (!target) {
      return jsonResponse(req, { ok: false, message: "Akun target tidak ditemukan." }, 404);
    }

    const isAdmin = actor.role === "admin";
    const isMgmpInScope =
      actor.role === "mgmp" &&
      target.mgmp_id === actor.mgmp_id &&
      (target.role === "user" || target.role === "pengawas" || target.id === actor.id);

    if (!isAdmin && !isMgmpInScope) {
      return jsonResponse(req, {
        ok: false,
        message: "Akses ditolak: Ketua MGMP hanya dapat mengelola akun Guru & Pengawas di wilayah MGMP-nya."
      }, 403);
    }

    // ---------- ACTION: update_user ----------
    if (action === "update_user") {
      const patch = body?.patch || {};
      const dbPatch: Record<string, unknown> = {};

      if (patch.nama !== undefined) dbPatch.nama_lengkap = String(patch.nama).trim();
      if (patch.sekolah !== undefined) dbPatch.unit_tugas = String(patch.sekolah).trim();

      if (patch.username !== undefined) {
        const cleanU = String(patch.username).trim().toLowerCase().replace(/\s+/g, "");
        if (cleanU.length < 3) {
          return jsonResponse(req, { ok: false, message: "Username minimal 3 karakter." }, 400);
        }
        dbPatch.username = cleanU;
      }

      if (patch.aktif !== undefined) {
        const nextAktif = Boolean(patch.aktif);
        if (target.id === actor.id && !nextAktif) {
          return jsonResponse(req, { ok: false, message: "Tidak dapat menonaktifkan akun yang sedang Anda gunakan." }, 400);
        }
        if (target.role === "admin" && target.aktif && !nextAktif) {
          const { count } = await adminClient
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("role", "admin")
            .eq("aktif", true);
          if ((count || 0) <= 1) {
            return jsonResponse(req, { ok: false, message: "Minimal harus ada 1 akun Master Admin aktif." }, 400);
          }
        }
        dbPatch.aktif = nextAktif;
      }

      if (patch.role !== undefined) {
        const nextRole = String(patch.role);
        if (!VALID_ROLES.has(nextRole)) {
          return jsonResponse(req, { ok: false, message: "Peran tidak valid." }, 400);
        }
        if (!isAdmin && nextRole !== target.role && !["user", "pengawas"].includes(nextRole)) {
          return jsonResponse(req, { ok: false, message: "Ketua MGMP tidak dapat mengubah peran ke Admin/MGMP." }, 403);
        }
        if (target.role === "admin" && nextRole !== "admin") {
          const { count } = await adminClient
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("role", "admin")
            .eq("aktif", true);
          if ((count || 0) <= 1) {
            return jsonResponse(req, { ok: false, message: "Minimal harus ada 1 akun Master Admin aktif." }, 400);
          }
        }
        dbPatch.role = nextRole;
      }

      if (isAdmin && patch.mgmpNama !== undefined) {
        const effRole = String(dbPatch.role || target.role);
        if (effRole === "admin") {
          dbPatch.mgmp_id = "all";
        } else {
          const mgmpNama = String(patch.mgmpNama).trim() || "MGMP PAK SMP Kab. Kapuas";
          const slug = slugMgmp(mgmpNama);
          await adminClient.from("mgmp_units").upsert({ id: slug, nama: mgmpNama });
          dbPatch.mgmp_id = slug;
        }
      }

      const { error: updErr } = await adminClient.from("profiles").update(dbPatch).eq("id", target.id);
      if (updErr) {
        return jsonResponse(req, { ok: false, message: updErr.message }, 400);
      }

      await adminClient.from("audit_logs").insert({
        actor_id: actor.id,
        action: "admin_update_user",
        target_id: target.id,
        details: { fields: Object.keys(dbPatch), role: dbPatch.role, aktif: dbPatch.aktif }
      });

      return jsonResponse(req, { ok: true, message: `Akun "${target.username}" berhasil diperbarui.` });
    }

    // ---------- ACTION: send_reset_link ----------
    if (action === "send_reset_link") {
      if (!target.email) {
        return jsonResponse(req, { ok: false, message: "Akun target belum memiliki alamat email." }, 400);
      }
      const redirectTo = resolveSafeRedirectUrl(body?.redirectTo);
      const { error: resetErr } = await adminClient.auth.resetPasswordForEmail(target.email, { redirectTo });
      if (resetErr) {
        return jsonResponse(req, { ok: false, message: resetErr.message }, 400);
      }

      await adminClient
        .from("profiles")
        .update({ must_change_password: true, reset_requested_at: null })
        .eq("id", target.id);

      await adminClient.from("audit_logs").insert({
        actor_id: actor.id,
        action: "admin_send_reset_link",
        target_id: target.id,
        details: { target_username: target.username }
      });

      return jsonResponse(req, {
        ok: true,
        message: `Tautan atur ulang kata sandi resmi telah dikirim ke ${target.email}.`
      });
    }

    // ---------- ACTION: delete_user (Master Admin ONLY) ----------
    if (action === "delete_user") {
      if (!isAdmin) {
        return jsonResponse(req, { ok: false, message: "Hanya Master Admin yang dapat menghapus akun secara permanen." }, 403);
      }
      if (target.id === actor.id) {
        return jsonResponse(req, { ok: false, message: "Tidak dapat menghapus akun yang sedang Anda gunakan." }, 400);
      }
      if (target.role === "admin") {
        const { count } = await adminClient
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "admin")
          .eq("aktif", true);
        if ((count || 0) <= 1) {
          return jsonResponse(req, { ok: false, message: "Minimal harus ada 1 akun Master Admin aktif." }, 400);
        }
      }

      await adminClient.from("audit_logs").insert({
        actor_id: actor.id,
        action: "admin_delete_user",
        target_id: null,
        details: { deleted_id: target.id, deleted_username: target.username, deleted_role: target.role }
      });

      const { error: delErr } = await adminClient.auth.admin.deleteUser(target.id);
      if (delErr) {
        return jsonResponse(req, { ok: false, message: delErr.message }, 400);
      }

      return jsonResponse(req, { ok: true, message: `Akun "${target.username}" berhasil dihapus permanen.` });
    }

    return jsonResponse(req, { ok: false, message: `Aksi "${action}" tidak dikenali.` }, 400);
  } catch {
    return jsonResponse(req, { ok: false, message: "Permintaan tidak valid." }, 400);
  }
});
