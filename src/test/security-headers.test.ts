import { describe, expect, it } from "vitest";

import {
  contentSecurityPolicy,
  securityHeaders,
  withSecurityHeaders,
} from "@/lib/security-headers";

const SUPABASE = "https://example-ref.supabase.co";

function directive(csp: string, name: string): string[] {
  const part = csp.split("; ").find((d) => d.startsWith(`${name} `));
  return part ? part.split(" ").slice(1) : [];
}

describe("contentSecurityPolicy", () => {
  it("lets the page talk only to itself and its own Supabase project", () => {
    const csp = contentSecurityPolicy({ supabaseUrl: SUPABASE, dev: false });
    expect(directive(csp, "connect-src")).toEqual([
      "'self'",
      "https://example-ref.supabase.co",
      "wss://example-ref.supabase.co",
      "https://api.pwnedpasswords.com",
    ]);
  });

  it("refuses framing, plugins and foreign scripts", () => {
    const csp = contentSecurityPolicy({ supabaseUrl: SUPABASE, dev: false });
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "script-src")).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directive(csp, "base-uri")).toEqual(["'self'"]);
  });

  it("drops a Supabase address that is missing, malformed or not https", () => {
    for (const supabaseUrl of [undefined, "not an address", "http://example-ref.supabase.co"]) {
      expect(directive(contentSecurityPolicy({ supabaseUrl, dev: false }), "connect-src")).toEqual([
        "'self'",
        "https://api.pwnedpasswords.com",
      ]);
    }
  });

  it("allows the local hot-reload websockets only in development", () => {
    const dev = directive(
      contentSecurityPolicy({ supabaseUrl: SUPABASE, dev: true }),
      "connect-src",
    );
    const prod = directive(
      contentSecurityPolicy({ supabaseUrl: SUPABASE, dev: false }),
      "connect-src",
    );
    expect(dev).toContain("ws://127.0.0.1:*");
    expect(prod.some((source) => source.startsWith("ws:"))).toBe(false);
  });
});

describe("securityHeaders", () => {
  it("sends HSTS only outside development", () => {
    expect(
      securityHeaders({ supabaseUrl: SUPABASE, dev: false })["Strict-Transport-Security"],
    ).toBeDefined();
    expect(
      securityHeaders({ supabaseUrl: SUPABASE, dev: true })["Strict-Transport-Security"],
    ).toBeUndefined();
  });

  it("never sets an opener policy, which would break the Google consent window", () => {
    expect(
      securityHeaders({ supabaseUrl: SUPABASE, dev: false })["Cross-Origin-Opener-Policy"],
    ).toBeUndefined();
  });
});

describe("withSecurityHeaders", () => {
  it("adds the headers and keeps status, body and the route's own headers", async () => {
    const original = new Response("hello", {
      status: 201,
      headers: { "Content-Type": "text/plain", "X-Frame-Options": "SAMEORIGIN" },
    });
    const secured = withSecurityHeaders(
      original,
      securityHeaders({ supabaseUrl: SUPABASE, dev: false }),
    );
    expect(secured.status).toBe(201);
    expect(await secured.text()).toBe("hello");
    expect(secured.headers.get("Content-Type")).toBe("text/plain");
    expect(secured.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(secured.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(secured.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });
});
