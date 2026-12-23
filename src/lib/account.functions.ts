import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Deletes the signed-in user's data and then their account. */
export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // End the Google Calendar connection first, so nothing of it outlives the account.
    try {
      const { disconnectGoogleCalendarFor } = await import("@/lib/google-calendar.server");
      await disconnectGoogleCalendarFor(context.userId);
    } catch (error) {
      // A failed or revoked Google grant must not strand the account. The local
      // connection and channel rows are still deleted below.
      console.error("deleteAccount: disconnecting Google Calendar failed", error);
    }

    // Tasks and subtasks go with their lists (cascade); RLS limits this to the caller's rows.
    const { error: dataError } = await context.supabase
      .from("lists")
      .delete()
      .eq("user_id", context.userId);
    if (dataError) {
      console.error("deleteAccount: removing data failed", dataError);
      throw new Error("Could not delete account data");
    }

    // Repeat rules go with their last task; remove any that are left, with their history.
    const { error: seriesError } = await context.supabase
      .from("task_series")
      .delete()
      .eq("user_id", context.userId);
    if (seriesError) {
      console.error("deleteAccount: removing repeat rules failed", seriesError);
      throw new Error("Could not delete account data");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: connectionsError } = await supabaseAdmin.from("app_user_connections").delete().eq("user_id", context.userId);
    if (connectionsError) throw new Error("Could not delete account data");
    const { error: channelsError } = await supabaseAdmin
      .from("google_calendar_channels")
      .delete()
      .eq("user_id", context.userId);
    if (channelsError) throw new Error("Could not delete account data");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error) {
      console.error("deleteAccount: removing user failed", error);
      throw new Error("Could not delete account");
    }
    return { ok: true };
  });
