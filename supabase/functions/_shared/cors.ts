// Shared CORS, Origin Allowlist & Response Helpers for SIAP-PAK-SMP Edge Functions

const DEFAULT_ALLOWED_ORIGINS = [
  "https://yarelkps123.github.io",
  "http://localhost:8765",
  "http://127.0.0.1:8765"
];

export function getAllowedOrigins(): string[] {
  const extra = (Deno.env.get("ALLOWED_ORIGINS") || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]));
}

export function buildCorsHeaders(req: Request): Record<string, string> {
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

export function jsonResponse(req: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export function resolveSafeRedirectUrl(requested?: string): string {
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
