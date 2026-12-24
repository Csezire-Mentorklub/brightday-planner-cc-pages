import { describe, expect, it, vi } from "vitest";

import { newPasswordProblem, newPasswordRefusal } from "@/lib/password";
import { isPwnedPassword, PWNED_RANGE_URL, rangeHasSuffix, sha1Hex } from "@/lib/pwned";

// SHA-1 of "password", a well-known leaked password.
const PASSWORD_SHA1 = "5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8";

function rangeReply(body: string, status = 200) {
  return vi.fn(async () => new Response(body, { status }));
}

describe("sha1Hex", () => {
  it("gives the uppercase hex digest", async () => {
    expect(await sha1Hex("password")).toBe(PASSWORD_SHA1);
  });
});

describe("rangeHasSuffix", () => {
  const suffix = PASSWORD_SHA1.slice(5);

  it("finds the suffix with a real count, in any letter case", () => {
    expect(rangeHasSuffix(`AAAA:1\r\n${suffix.toLowerCase()}:3861493\r\nBBBB:2`, suffix)).toBe(
      true,
    );
  });

  it("ignores padding rows, which have a count of 0", () => {
    expect(rangeHasSuffix(`${suffix}:0`, suffix)).toBe(false);
  });

  it("is false when the suffix is not listed", () => {
    expect(rangeHasSuffix("AAAA:1\nBBBB:2", suffix)).toBe(false);
  });
});

describe("isPwnedPassword", () => {
  it("sends only the first 5 hash characters, with padding asked for", async () => {
    const fetchRange = rangeReply(`${PASSWORD_SHA1.slice(5)}:10`);
    expect(await isPwnedPassword("password", fetchRange)).toBe(true);
    const [url, init] = fetchRange.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${PWNED_RANGE_URL}5BAA6`);
    expect(url).not.toContain(PASSWORD_SHA1.slice(5));
    expect(new Headers(init.headers).get("Add-Padding")).toBe("true");
  });

  it("is false for a password missing from the reply", async () => {
    expect(await isPwnedPassword("password", rangeReply("AAAA:1"))).toBe(false);
  });

  it("is null when the service refuses or cannot be reached", async () => {
    expect(await isPwnedPassword("password", rangeReply("", 503))).toBeNull();
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await isPwnedPassword("password", offline)).toBeNull();
  });
});

describe("newPasswordProblem", () => {
  it("accepts 10+ characters with lowercase, uppercase and a number", () => {
    expect(newPasswordProblem("Tavaszi-ut-2027")).toBeNull();
  });

  it("refuses a short password", () => {
    expect(newPasswordProblem("Rovid1")).toBe("auth.weakLength");
  });

  it("refuses a password without each kind of character", () => {
    expect(newPasswordProblem("csupakisbetu1")).toBe("auth.weakCharacters");
    expect(newPasswordProblem("CSUPANAGYBETU1")).toBe("auth.weakCharacters");
    expect(newPasswordProblem("NincsBenneSzam")).toBe("auth.weakCharacters");
  });
});

describe("newPasswordRefusal", () => {
  it("checks the rules before asking about leaks", async () => {
    const isPwned = vi.fn(async () => true);
    expect(await newPasswordRefusal("rovid", isPwned)).toBe("auth.weakLength");
    expect(isPwned).not.toHaveBeenCalled();
  });

  it("refuses a leaked password", async () => {
    expect(await newPasswordRefusal("Password123", async () => true)).toBe("auth.weakPwned");
  });

  it("lets the password through when the leak check cannot be made", async () => {
    expect(await newPasswordRefusal("Tavaszi-ut-2027", async () => null)).toBeNull();
    expect(await newPasswordRefusal("Tavaszi-ut-2027", async () => false)).toBeNull();
  });
});
