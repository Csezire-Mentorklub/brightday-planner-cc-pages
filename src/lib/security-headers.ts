// Security headers sent with every response of the app's own server.
//
// Scripts are limited to the app's own address. Inline scripts are still allowed
// because server rendering writes its hydration data inline; moving to per-request
// nonces would remove 'unsafe-inline'. The page may not be framed by any other
// site, and it may only talk to its own server, its own Supabase project and Have
// I Been Pwned (the data-leak check in pwned.ts).
// There is deliberately no Cross-Origin-Opener-Policy: the Google Calendar consent
// window hands its result back through window.opener.

import { PWNED_RANGE_URL } from "@/lib/pwned";

/** The Supabase project's address and its realtime (websocket) twin, or nothing. */
function supabaseOrigins(supabaseUrl: string | undefined): string[] {
  if (!supabaseUrl) return [];
  try {
    const url = new URL(supabaseUrl);
    if (url.protocol !== "https:") return [];
    return [url.origin, `wss://${url.host}`];
  } catch {
    return [];
  }
}

export function contentSecurityPolicy(options: {
  supabaseUrl?: string | undefined;
  dev: boolean;
}): string {
  const connect = [
    "'self'",
    ...supabaseOrigins(options.supabaseUrl),
    new URL(PWNED_RANGE_URL).origin,
  ];
  // The dev server's hot reload and devtools talk over local websockets.
  if (options.dev) connect.push("ws://localhost:*", "ws://127.0.0.1:*");
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'"],
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
    "img-src": ["'self'", "data:", "blob:"],
    "connect-src": connect,
    "frame-src": ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

export function securityHeaders(options: {
  supabaseUrl?: string | undefined;
  dev: boolean;
}): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Security-Policy": contentSecurityPolicy(options),
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  };
  // Browsers ignore HSTS over plain http, and the local dev server is plain http.
  if (!options.dev) headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  return headers;
}

/** The same response with the security headers added; a header the route set itself wins. */
export function withSecurityHeaders(response: Response, headers: Record<string, string>): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) {
    if (!secured.headers.has(name)) secured.headers.set(name, value);
  }
  return secured;
}
