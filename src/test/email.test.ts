import { describe, expect, it, vi } from "vitest";

import {
  EmailSendError,
  emailConfigError,
  emailFrom,
  maskEmails,
  sendTemplateEmail,
} from "../../supabase/functions-src/lib/send-email";
import { runDailySummaries } from "../../supabase/functions-src/lib/daily-summary";
import {
  dailySummaryHandler,
  siteUrl,
  unsubscribeHandler,
} from "../../supabase/functions-src/lib/handlers";
import {
  createUnsubscribeToken,
  unsubscribeApiUrl,
  unsubscribePageUrl,
  verifyUnsubscribeToken,
} from "@/lib/unsubscribe-token";

const USER = "6f1c2a4e-8b1d-4c3a-9e2f-1a2b3c4d5e6f";
const OTHER = "0d9e8f7a-6b5c-4d3e-8f1a-2b3c4d5e6f70";

describe("unsubscribe tokens", () => {
  it("name the user they were signed for", async () => {
    const token = await createUnsubscribeToken("secret", USER);
    expect(token.startsWith(`${USER}.`)).toBe(true);
    expect(await verifyUnsubscribeToken("secret", token)).toBe(USER);
  });

  it("refuse another secret, another user and malformed tokens", async () => {
    const token = await createUnsubscribeToken("secret", USER);
    const signature = token.slice(token.indexOf(".") + 1);
    expect(await verifyUnsubscribeToken("other-secret", token)).toBeNull();
    expect(await verifyUnsubscribeToken("secret", `${OTHER}.${signature}`)).toBeNull();
    expect(await verifyUnsubscribeToken("secret", USER)).toBeNull();
    expect(await verifyUnsubscribeToken("secret", `not-a-user.${signature}`)).toBeNull();
    expect(await verifyUnsubscribeToken("secret", "")).toBeNull();
    expect(await verifyUnsubscribeToken("", token)).toBeNull();
  });

  it("cannot be made without a secret", async () => {
    await expect(createUnsubscribeToken("", USER)).rejects.toThrow("UNSUBSCRIBE_SECRET");
  });

  it("go into the page and one-click addresses escaped", () => {
    expect(unsubscribePageUrl("https://app.example", "a.b+c")).toBe(
      "https://app.example/unsubscribe?token=a.b%2Bc",
    );
    expect(unsubscribeApiUrl("https://ref.supabase.co/functions/v1/", "a.b")).toBe(
      "https://ref.supabase.co/functions/v1/unsubscribe?token=a.b",
    );
  });
});

describe("sending email through Resend", () => {
  const reply = (status: number, body: unknown) =>
    vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    );

  it("posts the rendered template with the idempotency key and headers", async () => {
    const env = { RESEND_API_KEY: "re_test", EMAIL_FROM: "Teendők <napi@example.com>" };
    const fetchMock = reply(200, { id: "email-1" });

    const result = await sendTemplateEmail(
      "daily-summary",
      "user@example.com",
      {
        templateData: { lang: "en", unsubscribeUrl: "https://app.example/unsubscribe?token=t" },
        idempotencyKey: "daily-summary-1-2026-12-25",
        headers: {
          "List-Unsubscribe": "<https://ref.supabase.co/functions/v1/unsubscribe?token=t>",
        },
      },
      env,
      fetchMock,
    );

    expect(result).toEqual({ sent: true, id: "email-1" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    const headers = init?.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer re_test");
    expect(headers["Idempotency-Key"]).toBe("daily-summary-1-2026-12-25");
    const body = JSON.parse(String(init?.body));
    expect(body.from).toBe("Teendők <napi@example.com>");
    expect(body.to).toEqual(["user@example.com"]);
    expect(body.headers["List-Unsubscribe"]).toContain("/functions/v1/unsubscribe");
    expect(body.html).toContain("https://app.example/unsubscribe?token=t");
    expect(body.text.length).toBeGreaterThan(0);
  });

  it("reports a rate limit as limited and retryable", async () => {
    const error = await sendTemplateEmail(
      "daily-summary",
      "user@example.com",
      {},
      { RESEND_API_KEY: "re_test" },
      reply(429, {
        name: "rate_limit_exceeded",
        message: "Too many requests",
      }),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailSendError);
    expect((error as EmailSendError).limited).toBe(true);
    expect((error as EmailSendError).retryable).toBe(true);
  });

  it("reports a refused email as not retryable", async () => {
    const error = (await sendTemplateEmail(
      "daily-summary",
      "user@example.com",
      {},
      { RESEND_API_KEY: "re_test" },
      reply(422, {
        name: "validation_error",
        message: "Invalid `to` field",
      }),
    ).catch((e: unknown) => e)) as EmailSendError;
    expect(error.code).toBe("validation_error");
    expect(error.retryable).toBe(false);
    expect(error.limited).toBe(false);
  });

  it("needs an API key", async () => {
    await expect(sendTemplateEmail("daily-summary", "user@example.com", {}, {})).rejects.toThrow(
      "RESEND_API_KEY",
    );
  });
});

describe("the sender setting", () => {
  it("accepts an address or a named address, and tidies up a bare <address>", () => {
    expect(emailFrom("onboarding@resend.dev")).toBe("onboarding@resend.dev");
    expect(emailFrom("Teendők <onboarding@resend.dev>")).toBe("Teendők <onboarding@resend.dev>");
    expect(emailFrom("  Teendők<onboarding@resend.dev> ")).toBe("Teendők <onboarding@resend.dev>");
    expect(emailFrom("<onboarding@resend.dev>")).toBe("onboarding@resend.dev");
    expect(emailFrom('"Teendők <onboarding@resend.dev>"')).toBe("Teendők <onboarding@resend.dev>");
    expect(emailFrom(undefined)).toBe("Teendők <onboarding@resend.dev>");
  });

  it("refuses anything else as a configuration error", () => {
    for (const bad of ["Teendők", "onboarding@", "Teendők <>", "a@b <c@d.e>", "<a@b.c> x"]) {
      const error = (() => {
        try {
          emailFrom(bad);
          return null;
        } catch (e) {
          return e as EmailSendError;
        }
      })();
      expect(error, bad).toBeInstanceOf(EmailSendError);
      expect(error?.config, bad).toBe(true);
    }
  });

  it("is checked together with the API key before any send", () => {
    expect(emailConfigError({ EMAIL_FROM: "a@b.c" })?.code).toBe("missing_api_key");
    expect(emailConfigError({ RESEND_API_KEY: "re_x", EMAIL_FROM: "Teendők" })?.code).toBe(
      "invalid_from_address",
    );
    expect(emailConfigError({ RESEND_API_KEY: "re_x", EMAIL_FROM: "a@b.c" })).toBeNull();
  });
});

describe("which refusals are configuration errors", () => {
  it("counts a wrong key or sender, not a refused recipient", () => {
    expect(new EmailSendError(403, "invalid_api_key", "API key is invalid").config).toBe(true);
    expect(new EmailSendError(401, "restricted_api_key", "restricted").config).toBe(true);
    expect(
      new EmailSendError(422, "validation_error", "Invalid `from` field. The email address needs…")
        .config,
    ).toBe(true);
    expect(
      new EmailSendError(
        403,
        "validation_error",
        "You can only send testing emails to your own email address (me@example.com). To send emails to other recipients, please verify a domain, and change the `from` address to an email using this domain.",
      ).config,
    ).toBe(false);
    expect(new EmailSendError(429, "rate_limit_exceeded", "slow down").config).toBe(false);
  });

  it("masks every address before logging", () => {
    expect(maskEmails("only to your own address (me.name+x@gmail.com), not a@b.co")).toBe(
      "only to your own address (***@gmail.com), not ***@b.co",
    );
  });
});

describe("a daily summary run with a wrong setting", () => {
  it("stops before touching anyone and reports the setting", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const admin = { from: vi.fn() };
    const result = await runDailySummaries({
      now: new Date(),
      appUrl: "https://app.example",
      functionsUrl: "https://ref.supabase.co/functions/v1",
      env: { UNSUBSCRIBE_SECRET: "secret", RESEND_API_KEY: "re_test", EMAIL_FROM: "<broken" },
      admin: admin as never,
    });
    expect(result).toMatchObject({ checked: 0, sent: 0, configError: "invalid_from_address" });
    expect(admin.from).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("the daily-summary function", () => {
  const env = { CRON_SECRET: "cron-secret", SITE_URL: "https://app.example/" };
  const call = (authorization?: string) =>
    new Request("https://ref.supabase.co/functions/v1/daily-summary", {
      method: "POST",
      headers: authorization ? { Authorization: authorization } : {},
    });

  it("refuses a call without the scheduler's secret", async () => {
    const admin = { from: vi.fn() } as never;
    expect((await dailySummaryHandler(env, admin)(call())).status).toBe(401);
    expect((await dailySummaryHandler(env, admin)(call("Bearer wrong"))).status).toBe(401);
    expect((await dailySummaryHandler({}, admin)(call("Bearer x"))).status).toBe(500);
  });

  it("accepts the previous secret while it is being replaced", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const admin = { from: vi.fn() } as never;
    const response = await dailySummaryHandler(
      { ...env, CRON_SECRET: "new", CRON_SECRET_PREVIOUS: "cron-secret", UNSUBSCRIBE_SECRET: "s" },
      admin,
    )(call("Bearer cron-secret"));
    // Past the secret check: the run stops on the missing email settings instead.
    expect(response.status).not.toBe(401);
    errors.mockRestore();
  });

  it("links to the app only over https", () => {
    expect(siteUrl({ SITE_URL: "https://app.example/base/" })).toBe("https://app.example/base");
    expect(() => siteUrl({ SITE_URL: "http://app.example" })).toThrow("SITE_URL");
    expect(() => siteUrl({})).toThrow("SITE_URL");
  });
});

describe("the unsubscribe function", () => {
  const env = { UNSUBSCRIBE_SECRET: "secret" };
  function fakeAdmin() {
    const updates: unknown[] = [];
    const client = {
      from: () => ({
        update: (values: unknown) => ({
          eq: (_column: string, id: string) => {
            updates.push({ values, id });
            return Promise.resolve({ error: null });
          },
        }),
      }),
    };
    return { client: client as never, updates };
  }
  const at = (token: string, method = "POST") =>
    new Request(
      `https://ref.supabase.co/functions/v1/unsubscribe?token=${encodeURIComponent(token)}`,
      {
        method,
      },
    );

  it("turns the summary off for the user the token names", async () => {
    const { client, updates } = fakeAdmin();
    const token = await createUnsubscribeToken("secret", USER);
    const response = await unsubscribeHandler(env, client)(at(token));
    expect(response.status).toBe(200);
    expect(updates).toEqual([{ values: { digest_enabled: false }, id: USER }]);
  });

  it("changes nothing for a forged token or a plain visit", async () => {
    const { client, updates } = fakeAdmin();
    const token = await createUnsubscribeToken("other", USER);
    expect((await unsubscribeHandler(env, client)(at(token))).status).toBe(400);
    const real = await createUnsubscribeToken("secret", USER);
    expect((await unsubscribeHandler(env, client)(at(real, "GET"))).status).toBe(405);
    expect(updates).toEqual([]);
  });
});
