// Which web addresses the app may hand to an outside service as "come back here".
// The address of an incoming request is named by its caller, so it is only used
// when it is one of the app's own.

const APP_HOST_SUFFIXES = [".lovable.app", ".lovableproject.com"];

/** Extra addresses (a custom domain) from a comma-separated setting; invalid entries are dropped. */
export function parseTrustedOrigins(setting: string | undefined): string[] {
  const origins: string[] = [];
  for (const part of (setting ?? "").split(",")) {
    const value = part.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === "https:") origins.push(url.origin);
    } catch {
      // not an address
    }
  }
  return origins;
}

export function isTrustedAppOrigin(origin: string, extraOrigins: readonly string[] = []): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.origin !== origin) return false;
  if (extraOrigins.includes(url.origin)) return true;
  return APP_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
}

/**
 * The app's own address for this request. Behind the editor's local proxy the
 * forwarded host is used, and the preview address when there is none. Any
 * address that is not the app's own is refused.
 */
export function trustedAppOrigin(
  requestUrl: string,
  forwardedHost: string | null,
  previewOrigin: string,
  extraOrigins: readonly string[] = [],
): string {
  const url = new URL(requestUrl);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (local && !forwardedHost) return previewOrigin;
  const candidate = local ? `https://${forwardedHost}` : url.origin;
  if (!isTrustedAppOrigin(candidate, extraOrigins)) {
    throw new Error("This address is not one of the app's own addresses.");
  }
  return candidate;
}
