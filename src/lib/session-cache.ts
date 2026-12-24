// When the browser's cached data must be thrown away, so that one person's lists
// never show, even for a moment, to the next person signing in on the same tab.

/**
 * true when the session ended for any reason (sign-out button, another tab,
 * expiry) or the signed-in person changed; false for a refresh of the same
 * person's session.
 */
export function shouldClearCache(
  event: string,
  previousUserId: string | null,
  nextUserId: string | null,
): boolean {
  if (event === "SIGNED_OUT") return true;
  return previousUserId !== null && nextUserId !== null && previousUserId !== nextUserId;
}
