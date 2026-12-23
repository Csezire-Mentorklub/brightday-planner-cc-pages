import { afterEach, describe, expect, it, vi } from "vitest";

import { isTrustedAppOrigin, parseTrustedOrigins, trustedAppOrigin } from "@/lib/app-origin";
import { pushAddress } from "@/lib/google-calendar.server";

const PROJECT_ID = "a5a6d024-2676-42ee-a3fb-b7745de88267";
const PREVIEW = `https://project--${PROJECT_ID}-dev.lovable.app`;
const PUBLISHED = `https://project--${PROJECT_ID}.lovable.app`;
const EDITOR_PREVIEW = `https://id-preview--${PROJECT_ID}.lovable.app`;
const PROJECT_DOMAIN = `https://${PROJECT_ID}.lovableproject.com`;
const PUSH_PATH = "/api/public/google-calendar/push";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the return address handed to Google sign-in", () => {
  it("accepts only this project's own preview and published addresses", () => {
    for (const origin of [PREVIEW, PUBLISHED, EDITOR_PREVIEW, PROJECT_DOMAIN]) {
      expect(isTrustedAppOrigin(origin)).toBe(true);
      expect(trustedAppOrigin(`${origin}/_serverFn/x`, null, PREVIEW)).toBe(origin);
    }
  });

  it("refuses other apps on Lovable's domains", () => {
    const foreignOrigins = [
      "https://attacker.lovable.app",
      "https://project--another-project-dev.lovable.app",
      "https://project--another-project.lovable.app",
      "https://id-preview--another-project.lovable.app",
      "https://another-project.lovableproject.com",
    ];
    for (const origin of foreignOrigins) {
      expect(isTrustedAppOrigin(origin)).toBe(false);
      expect(() => trustedAppOrigin(`${origin}/x`, null, PREVIEW)).toThrow();
    }
  });

  it("refuses an address named by the caller that is not the app's own", () => {
    expect(() => trustedAppOrigin("https://evil.example/x", null, PREVIEW)).toThrow();
    expect(() => trustedAppOrigin("https://evil-lovable.app/x", null, PREVIEW)).toThrow();
    expect(() => trustedAppOrigin("https://lovable.app.evil.example/x", null, PREVIEW)).toThrow();
    expect(() =>
      trustedAppOrigin(`${PUBLISHED.replace("https:", "http:")}/x`, null, PREVIEW),
    ).toThrow();
  });

  it("ignores a forwarded host outside the local editor proxy", () => {
    expect(trustedAppOrigin(`${PUBLISHED}/x`, "evil.example", PREVIEW)).toBe(PUBLISHED);
  });

  it("checks the forwarded host behind the local editor proxy", () => {
    expect(
      trustedAppOrigin("http://localhost:8080/x", `id-preview--${PROJECT_ID}.lovable.app`, PREVIEW),
    ).toBe(EDITOR_PREVIEW);
    expect(() => trustedAppOrigin("http://localhost:8080/x", "evil.example", PREVIEW)).toThrow();
    expect(() =>
      trustedAppOrigin("http://localhost:8080/x", "attacker.lovable.app", PREVIEW),
    ).toThrow();
    expect(trustedAppOrigin("http://localhost:8080/x", null, PREVIEW)).toBe(PREVIEW);
    expect(() =>
      trustedAppOrigin("http://localhost:8080/x", null, "https://attacker.lovable.app"),
    ).toThrow();
  });

  it("accepts a custom or renamed domain only when it is listed", () => {
    const extra = parseTrustedOrigins(
      " https://teendok.hu/ , https://teendok.lovable.app , not-an-address, http://plain.example ",
    );
    expect(extra).toEqual(["https://teendok.hu", "https://teendok.lovable.app"]);
    expect(isTrustedAppOrigin("https://teendok.hu", extra)).toBe(true);
    expect(isTrustedAppOrigin("https://teendok.lovable.app", extra)).toBe(true);
    expect(isTrustedAppOrigin("https://teendok.hu")).toBe(false);
    expect(isTrustedAppOrigin("https://teendok.lovable.app")).toBe(false);
  });
});

describe("the address handed to Google push notifications", () => {
  it("uses this project's published address", () => {
    expect(pushAddress(new Request(`${PUBLISHED}/api/public/jobs/google-calendar-channels`))).toBe(
      `${PUBLISHED}${PUSH_PATH}`,
    );
  });

  it("uses the checked editor preview host behind the local proxy", () => {
    const request = new Request("http://localhost:8080/api/public/jobs/google-calendar-channels", {
      headers: { "x-forwarded-host": `id-preview--${PROJECT_ID}.lovable.app` },
    });
    expect(pushAddress(request)).toBe(`${EDITOR_PREVIEW}${PUSH_PATH}`);
    expect(
      pushAddress(new Request("http://localhost:8080/api/public/jobs/google-calendar-channels")),
    ).toBe(`${PREVIEW}${PUSH_PATH}`);
  });

  it("refuses another app's address", () => {
    expect(() =>
      pushAddress(
        new Request("https://attacker.lovable.app/api/public/jobs/google-calendar-channels"),
      ),
    ).toThrow();
  });

  it("allows an explicitly configured custom domain", () => {
    vi.stubEnv("APP_TRUSTED_ORIGINS", "https://teendok.lovable.app");
    expect(
      pushAddress(
        new Request("https://teendok.lovable.app/api/public/jobs/google-calendar-channels"),
      ),
    ).toBe(`https://teendok.lovable.app${PUSH_PATH}`);
  });
});
