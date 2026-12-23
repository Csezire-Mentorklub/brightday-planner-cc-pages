import { describe, expect, it } from "vitest";

import { isTrustedAppOrigin, parseTrustedOrigins, trustedAppOrigin } from "@/lib/app-origin";

const PREVIEW = "https://project--abc-dev.lovable.app";

describe("the return address handed to Google sign-in", () => {
  it("accepts the app's own preview and published addresses", () => {
    expect(trustedAppOrigin("https://id-preview--abc.lovable.app/_serverFn/x", null, PREVIEW)).toBe(
      "https://id-preview--abc.lovable.app",
    );
    expect(trustedAppOrigin("https://teendok.lovable.app/x", null, PREVIEW)).toBe(
      "https://teendok.lovable.app",
    );
  });

  it("refuses an address named by the caller that is not the app's own", () => {
    expect(() => trustedAppOrigin("https://evil.example/x", null, PREVIEW)).toThrow();
    expect(() => trustedAppOrigin("https://evil-lovable.app/x", null, PREVIEW)).toThrow();
    expect(() => trustedAppOrigin("https://lovable.app.evil.example/x", null, PREVIEW)).toThrow();
    expect(() => trustedAppOrigin("http://teendok.lovable.app/x", null, PREVIEW)).toThrow();
  });

  it("ignores a forwarded host outside the local editor proxy", () => {
    expect(trustedAppOrigin("https://teendok.lovable.app/x", "evil.example", PREVIEW)).toBe(
      "https://teendok.lovable.app",
    );
  });

  it("checks the forwarded host behind the local editor proxy", () => {
    expect(trustedAppOrigin("http://localhost:8080/x", "id-preview--abc.lovable.app", PREVIEW)).toBe(
      "https://id-preview--abc.lovable.app",
    );
    expect(() => trustedAppOrigin("http://localhost:8080/x", "evil.example", PREVIEW)).toThrow();
    expect(trustedAppOrigin("http://localhost:8080/x", null, PREVIEW)).toBe(PREVIEW);
  });

  it("accepts a custom domain only when it is listed", () => {
    const extra = parseTrustedOrigins(" https://teendok.hu/ , not-an-address, http://plain.example ");
    expect(extra).toEqual(["https://teendok.hu"]);
    expect(isTrustedAppOrigin("https://teendok.hu", extra)).toBe(true);
    expect(isTrustedAppOrigin("https://teendok.hu")).toBe(false);
  });
});
