import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

/**
 * Deletes a user's data and then the account, with the admin client.
 *
 * A sign-in token stays valid for a short while after its account is deleted; the
 * profile goes with the account, so a missing profile means the account is gone
 * ("gone"), and nothing is done for it.
 *
 * Every per-user table cascades from profiles, so deleting the user removes everything.
 * Lists (with their tasks) and repeat rules are deleted first as a safety net.
 */
export async function deleteAccountData(
  admin: SupabaseClient<Database>,
  userId: string,
): Promise<"deleted" | "gone" | "failed"> {
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) {
    console.error("deleteAccount: reading the profile failed", profileError.message);
    return "failed";
  }
  if (!profile) return "gone";

  for (const table of ["lists", "task_series"] as const) {
    const { error } = await admin.from(table).delete().eq("user_id", userId);
    if (error) {
      console.error(`deleteAccount: removing ${table} failed`, error.message);
      return "failed";
    }
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("deleteAccount: removing the user failed", error.message);
    return "failed";
  }
  return "deleted";
}
