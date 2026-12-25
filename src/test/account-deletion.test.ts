import { describe, expect, it, vi } from "vitest";

import { deleteAccountData } from "../../supabase/functions-src/lib/account-deletion";
import { deleteAccountHandler } from "../../supabase/functions-src/lib/handlers";

const USER = "00000000-0000-4000-8000-000000000001";

/** A stand-in admin client recording what was deleted. */
function fakeAdmin(
  options: { profile?: boolean; deleteError?: string; tokenUser?: string | null } = {},
) {
  const deleted: string[] = [];
  const deleteUser = vi.fn().mockResolvedValue({ error: null });
  const client = {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({ data: options.profile === false ? null : { id: USER }, error: null }),
        }),
      }),
      delete: () => ({
        eq: () => {
          deleted.push(table);
          return Promise.resolve({
            error: options.deleteError === table ? { message: "refused" } : null,
          });
        },
      }),
    }),
    auth: {
      getUser: vi
        .fn()
        .mockResolvedValue(
          options.tokenUser === null
            ? { data: { user: null }, error: { message: "bad token" } }
            : { data: { user: { id: options.tokenUser ?? USER } }, error: null },
        ),
      admin: { deleteUser },
    },
  };
  return { client: client as never, deleted, deleteUser };
}

describe("account deletion", () => {
  it("removes lists and repeat rules, then the account", async () => {
    const { client, deleted, deleteUser } = fakeAdmin();
    await expect(deleteAccountData(client, USER)).resolves.toBe("deleted");
    expect(deleted).toEqual(["lists", "task_series"]);
    expect(deleteUser).toHaveBeenCalledWith(USER);
  });

  it("does nothing for an account that is already gone", async () => {
    const { client, deleted, deleteUser } = fakeAdmin({ profile: false });
    await expect(deleteAccountData(client, USER)).resolves.toBe("gone");
    expect(deleted).toEqual([]);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("keeps the account when its data could not be removed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, deleteUser } = fakeAdmin({ deleteError: "lists" });
    await expect(deleteAccountData(client, USER)).resolves.toBe("failed");
    expect(deleteUser).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("the delete-account function", () => {
  const post = (headers: Record<string, string> = {}) =>
    new Request("https://ref.supabase.co/functions/v1/delete-account", { method: "POST", headers });

  it("answers the browser's preflight and refuses other methods", async () => {
    const handler = deleteAccountHandler({}, fakeAdmin().client);
    const preflight = await handler(
      new Request("https://x/functions/v1/delete-account", { method: "OPTIONS" }),
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect((await handler(new Request("https://x/functions/v1/delete-account"))).status).toBe(405);
  });

  it("refuses a call without a valid sign-in token", async () => {
    const { client, deleteUser } = fakeAdmin({ tokenUser: null });
    const handler = deleteAccountHandler({}, client);
    expect((await handler(post())).status).toBe(401);
    expect((await handler(post({ Authorization: "Bearer forged" }))).status).toBe(401);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("deletes the account the token belongs to", async () => {
    const { client, deleteUser } = fakeAdmin();
    const response = await deleteAccountHandler({}, client)(post({ Authorization: "Bearer t" }));
    expect(response.status).toBe(200);
    expect(deleteUser).toHaveBeenCalledWith(USER);
  });
});
