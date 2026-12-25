// The page's security rules. GitHub Pages sends no headers of our choosing, so the
// Content-Security-Policy goes into index.html as a <meta http-equiv> tag at build time
// (see vite.config.ts). A meta policy cannot carry frame-ancestors, and there is no
// X-Frame-Options, Strict-Transport-Security or Permissions-Policy: Pages enforces HTTPS.
//
// Scripts are limited to the app's own files: the static build has no inline scripts.
// The page may only talk to its own Supabase project (database, sign-in, realtime and
// Edge Functions) and Have I Been Pwned (the data-leak check in pwned.ts).

import { PWNED_RANGE_URL } from "./pwned";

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

export function contentSecurityPolicy(options: { supabaseUrl?: string | undefined }): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'"],
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
    "img-src": ["'self'", "data:", "blob:"],
    "connect-src": [
      "'self'",
      ...supabaseOrigins(options.supabaseUrl),
      new URL(PWNED_RANGE_URL).origin,
    ],
    "frame-src": ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

/** The tags that carry the security rules in the page's <head>. */
export function securityMetaTags(options: { supabaseUrl?: string | undefined }): string {
  const csp = contentSecurityPolicy(options).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return [
    `<meta http-equiv="Content-Security-Policy" content="${csp}" />`,
    `<meta name="referrer" content="strict-origin-when-cross-origin" />`,
  ].join("\n    ");
}
