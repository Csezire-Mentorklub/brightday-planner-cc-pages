import { describe, expect, it } from "vitest";

import { contentSecurityPolicy, securityMetaTags } from "@/lib/security-headers";

const SUPABASE = "https://example-ref.supabase.co";

function directive(csp: string, name: string): string[] {
  const part = csp.split("; ").find((d) => d.startsWith(`${name} `));
  return part ? part.split(" ").slice(1) : [];
}

describe("contentSecurityPolicy", () => {
  it("lets the page talk only to itself, its own Supabase project and the leak check", () => {
    const csp = contentSecurityPolicy({ supabaseUrl: SUPABASE });
    expect(directive(csp, "connect-src")).toEqual([
      "'self'",
      "https://example-ref.supabase.co",
      "wss://example-ref.supabase.co",
      "https://api.pwnedpasswords.com",
    ]);
  });

  it("allows only the app's own scripts, with no inline scripts", () => {
    const csp = contentSecurityPolicy({ supabaseUrl: SUPABASE });
    expect(directive(csp, "script-src")).toEqual(["'self'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "base-uri")).toEqual(["'self'"]);
    expect(directive(csp, "frame-src")).toEqual(["'none'"]);
  });

  it("leaves out frame-ancestors, which a meta policy cannot carry", () => {
    expect(directive(contentSecurityPolicy({ supabaseUrl: SUPABASE }), "frame-ancestors")).toEqual(
      [],
    );
  });

  it("drops a Supabase address that is missing, malformed or not https", () => {
    for (const supabaseUrl of [undefined, "not an address", "http://example-ref.supabase.co"]) {
      expect(directive(contentSecurityPolicy({ supabaseUrl }), "connect-src")).toEqual([
        "'self'",
        "https://api.pwnedpasswords.com",
      ]);
    }
  });
});

describe("securityMetaTags", () => {
  it("puts the policy and the referrer rule into meta tags", () => {
    const tags = securityMetaTags({ supabaseUrl: SUPABASE });
    expect(tags).toContain('<meta http-equiv="Content-Security-Policy" content="default-src');
    expect(tags).toContain("connect-src 'self' https://example-ref.supabase.co");
    expect(tags).toContain('<meta name="referrer" content="strict-origin-when-cross-origin" />');
  });

  it("escapes quotes so a value cannot end the attribute", () => {
    const tags = securityMetaTags({ supabaseUrl: 'https://x.supabase.co/"><script>' });
    expect(tags).not.toContain("<script>");
  });
});
