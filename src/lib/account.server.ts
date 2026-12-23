import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

/**
 * A sign-in token stays valid for a short while after its account is deleted.
 * The profile goes with the account, so its absence means the account is gone.
 */
export async function requireExistingAccount(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<void> {
  const { data, error } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (error) {
    console.error("requireExistingAccount: reading the profile failed", error);
    throw new Error("Could not verify the account");
  }
  if (!data) throw new Error("Unauthorized: this account no longer exists");
}
