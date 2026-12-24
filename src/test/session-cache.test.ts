import { describe, expect, it } from "vitest";

import { shouldClearCache } from "@/lib/session-cache";

const A = "adb754be-0000-4000-8000-000000000001";
const B = "20636a14-0000-4000-8000-000000000002";

describe("shouldClearCache", () => {
  it("clears whenever the session ends, however it ended", () => {
    expect(shouldClearCache("SIGNED_OUT", A, null)).toBe(true);
    expect(shouldClearCache("SIGNED_OUT", null, null)).toBe(true);
  });

  it("clears when a different person signs in on the same tab", () => {
    expect(shouldClearCache("SIGNED_IN", A, B)).toBe(true);
  });

  it("keeps the cache when the same person's session is refreshed or confirmed", () => {
    expect(shouldClearCache("SIGNED_IN", A, A)).toBe(false);
    expect(shouldClearCache("TOKEN_REFRESHED", A, A)).toBe(false);
    expect(shouldClearCache("USER_UPDATED", A, A)).toBe(false);
  });

  it("keeps the cache on the first session of the page", () => {
    expect(shouldClearCache("INITIAL_SESSION", null, A)).toBe(false);
    expect(shouldClearCache("SIGNED_IN", null, A)).toBe(false);
  });
});
