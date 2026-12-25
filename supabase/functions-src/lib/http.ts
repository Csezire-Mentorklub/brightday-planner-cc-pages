// Small helpers shared by the Edge Functions.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

import type { Env } from "./send-email";

// The page calls the functions from its own address with a bearer token, never with
// cookies, so any origin may read the answer.
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

/** The answer to a CORS preflight, or a refusal of anything but POST; null for a POST. */
export function preflight(request: Request): Response | null {
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return json({ ok: false }, 405);
  return null;
}

/**
 * The admin client. The service role key exists only in the function's environment
 * (Supabase provides SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to every function).
 */
export function adminClient(env: Env): SupabaseClient<Database> {
  const url = env["SUPABASE_URL"];
  const key = env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** <Supabase URL>/functions/v1, where the functions themselves are served. */
export function functionsUrl(env: Env): string {
  return `${(env["SUPABASE_URL"] ?? "").replace(/\/+$/, "")}/functions/v1`;
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Compares two secrets through their hashes, in time that does not depend on the content. */
export async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** The bearer token of a request, or null. */
export function bearer(request: Request): string | null {
  const match = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}
