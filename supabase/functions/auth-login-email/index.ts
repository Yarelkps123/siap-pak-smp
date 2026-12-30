// Edge Function: auth-login-email
// Login aman menggunakan username ATAU email di sisi server.
// Menghilangkan kebutuhan RPC publik `resolve_email_by_username` sehingga
// mencegah enumerasi email pengguna oleh pihak tak dikenal.

import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { buildCorsHeaders, jsonResponse } from "../_shared/cors.ts";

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
    const password = String(body?.password || "");
    const expectedRole = String(body?.expectedRole || "").trim();

    if (!identifier || !password) {
      return jsonResponse(req, { ok: false, message: "Username/email dan kata sandi wajib diisi." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    // Resolve username -> email exclusively on the server (never leaked on wrong password)
    let email = identifier.toLowerCase();
    if (!identifier.includes("@")) {
      const { data: profLookup } = await adminClient
        .from("profiles")
        .select("email, aktif")
        .ilike("username", identifier)
        .maybeSingle();

      if (!profLookup || !profLookup.email || !profLookup.aktif) {
        return jsonResponse(req, { ok: false, message: "Email/username atau kata sandi salah." }, 401);
      }
      email = String(profLookup.email).trim().toLowerCase();
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { data: authData, error: authErr } = await authClient.auth.signInWithPassword({
      email,
      password
    });

    if (authErr || !authData?.session || !authData?.user) {
      const errLow = String(authErr?.message || "").toLowerCase();
      const msg = errLow.includes("email not confirmed")
        ? "Email Anda belum dikonfirmasi. Silakan periksa kotak masuk atau folder Spam."
        : "Email/username atau kata sandi salah.";
      return jsonResponse(req, { ok: false, message: msg }, 401);
    }

    const { data: profile } = await adminClient
      .from("profiles")
      .select("*, mgmp_units(nama)")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (!profile || !profile.aktif) {
      return jsonResponse(req, { ok: false, message: "Akun ini sedang dinonaktifkan oleh Master Admin." }, 403);
    }

    if (expectedRole && profile.role !== expectedRole) {
      return jsonResponse(req, {
        ok: false,
        message: `Peran akun tidak sesuai. Silakan pilih tab peran yang sesuai dengan akun "${profile.username}".`
      }, 403);
    }

    return jsonResponse(req, {
      ok: true,
      session: {
        access_token: authData.session.access_token,
        refresh_token: authData.session.refresh_token
      },
      profile
    });
  } catch {
    return jsonResponse(req, { ok: false, message: "Permintaan login tidak valid." }, 400);
  }
});
