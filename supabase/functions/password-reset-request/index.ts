// Edge Function: password-reset-request
// Mengirim tautan atur ulang kata sandi resmi melalui email pendaftaran awal
// di sisi server tanpa membocorkan apakah username/email terdaftar (anti-enumerasi).

import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { buildCorsHeaders, jsonResponse, resolveSafeRedirectUrl } from "../_shared/cors.ts";

const GENERIC_OK_MSG =
  "Jika akun tersebut terdaftar dan aktif, tautan atur ulang kata sandi telah dikirim ke email pendaftaran awal. Silakan periksa kotak masuk atau folder Spam.";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { ok: false, message: "Metode tidak diizinkan." }, 405);
  }

  try {
    const body = await req.json();
    const identifier = String(body?.identifier || "").trim();
    const redirectTo = resolveSafeRedirectUrl(body?.redirectTo);

    if (!identifier || identifier.length < 3) {
      return jsonResponse(req, {
        ok: false,
        message: "Masukkan email pendaftaran awal atau username akun Anda."
      }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    // Resolve email strictly on server
    let targetEmail = "";
    let targetUserId: string | null = null;
    if (identifier.includes("@")) {
      const { data: prof } = await adminClient
        .from("profiles")
        .select("id, email, aktif")
        .ilike("email", identifier)
        .maybeSingle();
      if (prof?.aktif && prof?.email) {
        targetEmail = String(prof.email).trim().toLowerCase();
        targetUserId = prof.id;
      }
    } else {
      const { data: prof } = await adminClient
        .from("profiles")
        .select("id, email, aktif")
        .ilike("username", identifier)
        .maybeSingle();
      if (prof?.aktif && prof?.email) {
        targetEmail = String(prof.email).trim().toLowerCase();
        targetUserId = prof.id;
      }
    }

    if (targetEmail && targetUserId) {
      await adminClient.auth.resetPasswordForEmail(targetEmail, { redirectTo });
      await adminClient
        .from("profiles")
        .update({ reset_requested_at: new Date().toISOString().slice(0, 10) })
        .eq("id", targetUserId);
      await adminClient.from("audit_logs").insert({
        actor_id: targetUserId,
        action: "password_reset_requested",
        target_id: targetUserId,
        details: { via: identifier.includes("@") ? "email" : "username" }
      });
    }

    // Always return the same neutral message to prevent account enumeration
    return jsonResponse(req, { ok: true, message: GENERIC_OK_MSG });
  } catch {
    return jsonResponse(req, { ok: false, message: "Terjadi kesalahan saat memproses permintaan reset." }, 500);
  }
});
