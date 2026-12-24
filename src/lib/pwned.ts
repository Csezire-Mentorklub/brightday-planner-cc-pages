// Asks Have I Been Pwned whether a password appeared in a known data leak, without
// sending the password: only the first 5 characters of its SHA-1 hash leave the
// browser, and the match is decided here (k-anonymity). The answer is padded, so
// the size of the reply says nothing about the prefix either.
//
// This runs in the browser, so it guards people using the app, not someone calling
// Supabase directly; the password rules in the Supabase project stay the real gate.

export const PWNED_RANGE_URL = "https://api.pwnedpasswords.com/range/";
const TIMEOUT_MS = 4000;

export async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/** Whether the range reply lists this hash suffix with a real count (padding rows have 0). */
export function rangeHasSuffix(body: string, suffix: string): boolean {
  const wanted = suffix.toUpperCase();
  return body.split(/\r?\n/).some((line) => {
    const [found, count] = line.trim().split(":");
    return found?.toUpperCase() === wanted && Number(count) > 0;
  });
}

/**
 * true when the password is in a known leak, false when it is not, and null when
 * the service could not be asked (offline, slow, refused): the caller lets the
 * password through then, because the server-side rules still apply.
 */
export async function isPwnedPassword(
  password: string,
  fetchRange: typeof fetch = fetch,
): Promise<boolean | null> {
  try {
    const hash = await sha1Hex(password);
    const response = await fetchRange(`${PWNED_RANGE_URL}${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return rangeHasSuffix(await response.text(), hash.slice(5));
  } catch {
    return null;
  }
}
