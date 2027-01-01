// Edge Function: password-reset-request (Self-contained / Single-file)
// Mengirim tautan atur ulang kata sandi resmi melalui email pendaftaran awal
// di sisi server tanpa membocorkan apakah username/email terdaftar (anti-enumerasi).
// Saat deploy via Dashboard Supabase: NONAKTIFKAN "Verify JWT" untuk fungsi ini.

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
      const { error: resetErr } = await adminClient.auth.resetPasswordForEmail(targetEmail, { redirectTo });
      if (resetErr) {
        console.error("resetPasswordForEmail failed:", resetErr.message);
      }
      await adminClient
        .from("profiles")
        .update({ reset_requested_at: new Date().toISOString().slice(0, 10) })
        .eq("id", targetUserId);
      await adminClient.from("audit_logs").insert({
        actor_id: targetUserId,
        action: "password_reset_requested",
        target_id: targetUserId,
        details: {
          via: identifier.includes("@") ? "email" : "username",
          delivery: resetErr ? "failed" : "sent",
          error: resetErr ? resetErr.message : null
        }
      });
    }

    // Always return the same neutral message to prevent account enumeration
    return jsonResponse(req, { ok: true, message: GENERIC_OK_MSG });
  } catch {
    return jsonResponse(req, { ok: false, message: "Terjadi kesalahan saat memproses permintaan reset." }, 500);
  }
});
