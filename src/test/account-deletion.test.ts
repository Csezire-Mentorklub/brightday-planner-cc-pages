import { beforeEach, describe, expect, it, vi } from "vitest";

import { safeInlineJson } from "@/lib/inline-json";

const mocks = vi.hoisted(() => ({
  disconnect: vi.fn(),
  deleteUser: vi.fn(),
  userFrom: vi.fn(),
  adminFrom: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/google-calendar.server", () => ({
  disconnectGoogleCalendarFor: mocks.disconnect,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: mocks.adminFrom,
    auth: { admin: { deleteUser: mocks.deleteUser } },
  },
}));

import { deleteAccount } from "@/lib/account.functions";

type DeleteAccountHandler = (input: {
  context: { userId: string; supabase: { from: typeof mocks.userFrom } };
}) => Promise<{ ok: boolean }>;

function successfulDeleteQuery() {
  return { delete: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) };
}

describe("account deletion when Google disconnect fails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.userFrom.mockImplementation(successfulDeleteQuery);
    mocks.adminFrom.mockImplementation(successfulDeleteQuery);
    mocks.deleteUser.mockResolvedValue({ error: null });
    mocks.disconnect.mockRejectedValue(new Error("Gateway unavailable"));
  });

  it("logs the failure, removes local rows and deletes the account", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const handler = deleteAccount as unknown as DeleteAccountHandler;
    await expect(
      handler({
        context: {
          userId: "00000000-0000-4000-8000-000000000001",
          supabase: { from: mocks.userFrom },
        },
      }),
    ).resolves.toEqual({ ok: true });

    expect(log).toHaveBeenCalledWith(
      "deleteAccount: disconnecting Google Calendar failed",
      expect.any(Error),
    );
    expect(mocks.adminFrom).toHaveBeenCalledWith("app_user_connections");
    expect(mocks.adminFrom).toHaveBeenCalledWith("google_calendar_channels");
    expect(mocks.deleteUser).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001");
    log.mockRestore();
  });
});

describe("inline OAuth JSON", () => {
  it("escapes every less-than sign without changing the parsed value", () => {
    const value = { error: '</script><script>alert("x")</script>' };
    const serialized = safeInlineJson(value);
    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c/script>");
    expect(JSON.parse(serialized)).toEqual(value);
  });
});
