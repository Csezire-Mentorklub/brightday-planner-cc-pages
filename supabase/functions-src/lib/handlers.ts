// The Edge Functions' request handlers, written against the web Request/Response API so
// they can be tested without Deno. The entry files (../<name>.ts) only start them.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { verifyUnsubscribeToken } from "@/lib/unsubscribe-token";

import { deleteAccountData } from "./account-deletion";
import { runDailySummaries } from "./daily-summary";
import { adminClient, bearer, functionsUrl, json, preflight, sameSecret } from "./http";
import type { Env } from "./send-email";

type Handler = (request: Request) => Promise<Response>;
type Admin = SupabaseClient<Database>;

/**
 * Checks the bearer secret of the scheduled call (pg_cron sends it from the Supabase
 * Vault). CRON_SECRET_PREVIOUS keeps the old secret valid while it is being replaced.
 */
export async function authenticateCron(request: Request, env: Env): Promise<Response | null> {
  const current = env["CRON_SECRET"];
  if (!current) return json({ ok: false, error: "configuration" }, 500);
  const token = bearer(request);
  if (!token) return json({ ok: false }, 401);
  const previous = env["CRON_SECRET_PREVIOUS"];
  const ok =
    (await sameSecret(token, current)) || (!!previous && (await sameSecret(token, previous)));
  return ok ? null : json({ ok: false }, 401);
}

/** The app's address for the email's links: SITE_URL, https only, without a trailing slash. */
export function siteUrl(env: Env): string {
  const configured = env["SITE_URL"]?.trim();
  if (!configured?.startsWith("https://")) throw new Error("SITE_URL is not configured");
  return configured.replace(/\/+$/, "");
}

/** daily-summary: called every hour by pg_cron. */
export function dailySummaryHandler(env: Env, admin?: Admin): Handler {
  return async (request) => {
    const refused = preflight(request);
    if (refused) return refused;
    const authFailure = await authenticateCron(request, env);
    if (authFailure) return authFailure;

    const result = await runDailySummaries({
      now: new Date(),
      appUrl: siteUrl(env),
      functionsUrl: functionsUrl(env),
      env,
      admin: admin ?? adminClient(env),
    });
    // A configuration error is a failed run: it shows as 500 in the scheduler's log.
    return json(
      { success: result.configError === null, ...result },
      result.configError === null ? 200 : 500,
    );
  };
}

/**
 * unsubscribe: turns the daily summary off for the user a signed token names. Public:
 * mail apps call it for a one-click unsubscribe (RFC 8058), and the /unsubscribe page
 * after the user confirms. Only POST changes anything, so link scanners do not.
 */
export function unsubscribeHandler(env: Env, admin?: Admin): Handler {
  return async (request) => {
    const refused = preflight(request);
    if (refused) return refused;
    const token = new URL(request.url).searchParams.get("token") ?? "";
    const userId = await verifyUnsubscribeToken(env["UNSUBSCRIBE_SECRET"] ?? "", token);
    if (!userId) return json({ ok: false }, 400);

    const { error } = await (admin ?? adminClient(env))
      .from("profiles")
      .update({ digest_enabled: false })
      .eq("id", userId);
    if (error) {
      console.error("unsubscribe: could not turn the daily summary off", error.message);
      return json({ ok: false }, 500);
    }
    return json({ ok: true });
  };
}

/** delete-account: deletes the signed-in caller's data and account. */
export function deleteAccountHandler(env: Env, admin?: Admin): Handler {
  return async (request) => {
    const refused = preflight(request);
    if (refused) return refused;
    const token = bearer(request);
    if (!token) return json({ ok: false }, 401);
    const client = admin ?? adminClient(env);

    // The sign-in server checks the token; the publishable key is not a user token.
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return json({ ok: false }, 401);

    const outcome = await deleteAccountData(client, data.user.id);
    return outcome === "deleted"
      ? json({ ok: true })
      : json({ ok: false }, outcome === "gone" ? 401 : 500);
  };
}
