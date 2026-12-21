import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Deletes the signed-in user's data and then their account. */
export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Tasks and subtasks go with their lists (cascade); RLS limits this to the caller's rows.
    const { error: dataError } = await context.supabase
      .from("lists")
      .delete()
      .eq("user_id", context.userId);
    if (dataError) {
      console.error("deleteAccount: removing data failed", dataError);
      throw new Error("Could not delete account data");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) {
      console.error("deleteAccount: removing user failed", error);
      throw new Error("Could not delete account");
    }
    return { ok: true };
  });
