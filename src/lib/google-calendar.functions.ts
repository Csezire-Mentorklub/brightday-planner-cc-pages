import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import {
  authorizeAppUserOAuth,
  exchangeAppUserOAuthCode,
} from "@/integrations/lovable/appUserConnector";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { saveConnectionKeyForUser } from "@/lib/appUserConnections.server";
import {
  disconnectGoogleCalendarFor,
  GATEWAY_BASE_URL,
  GOOGLE_CALENDAR_ID,
  GOOGLE_CALENDAR_SCOPES,
  googleCalendarEvents,
  googleCalendarState,
  pushAddress,
  startGoogleWatch,
} from "@/lib/google-calendar.server";

/** Starts the Google consent for the signed-in user (read-only access to events). */
export const startGoogleCalendarConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const clientAPIKey = process.env["GOOGLE_CALENDAR_APP_USER_CONNECTOR_CLIENT_API_KEY"];
    if (!clientAPIKey) throw new Error("GOOGLE_CALENDAR_APP_USER_CONNECTOR_CLIENT_API_KEY is not set");
    const request = getRequest();
    if (!request) throw new Error("OAuth must start from an app request.");
    const url = new URL(request.url);
    // x-forwarded-host is proxy-sanitized only behind the sandbox's localhost
    // rewrite; elsewhere it is client-spoofable, so trust the request URL.
    const sandboxHost =
      url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
    const returnUrl = new URL(
      "/api/oauth/google/return",
      sandboxHost ? `https://${sandboxHost}` : url.origin,
    ).toString();

    const { authorizationUrl } = await authorizeAppUserOAuth({
      gatewayBaseUrl: GATEWAY_BASE_URL,
      connectorId: GOOGLE_CALENDAR_ID,
      appUserId: context.userId,
      clientAPIKey,
      returnUrl,
      credentialsConfiguration: { scopes: GOOGLE_CALENDAR_SCOPES },
    });
    return { authorizationUrl };
  });

/** Turns the one-time code from the consent window into the stored connection. */
export const completeGoogleCalendarConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ code: z.string().min(1).max(2000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(
      GATEWAY_BASE_URL,
      data.code,
    );
    if (connectorId !== GOOGLE_CALENDAR_ID) {
      throw new Error("OAuth completion returned the wrong connector");
    }
    await saveConnectionKeyForUser(context.userId, connectorId, connectionAPIKey);
    // Ask Google to tell us about calendar changes. If this fails the connection
    // still works; the daily job creates the channel later.
    try {
      const request = getRequest();
      if (request) await startGoogleWatch(context.userId, connectionAPIKey, pushAddress(request));
    } catch (error) {
      console.error("Google Calendar: creating the push channel failed", error);
    }
    return { ok: true };
  });

export const getGoogleCalendarStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({ state: await googleCalendarState(context.userId) }));

const MAX_RANGE_MS = 62 * 86_400_000;

/** The signed-in user's Google Calendar events between two moments. Read-only. */
export const getGoogleCalendarEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({ from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }) })
      .refine((r) => {
        const span = Date.parse(r.to) - Date.parse(r.from);
        return span > 0 && span <= MAX_RANGE_MS;
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    googleCalendarEvents(context.supabase, context.userId, data.from, data.to),
  );

export const disconnectGoogleCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await disconnectGoogleCalendarFor(context.userId);
    return { ok: true };
  });
