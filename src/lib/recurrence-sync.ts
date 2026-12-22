import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

import { planMissed, type Clock } from "./recurrence";

/**
 * Moves repeating tasks set to "skip to the next one" past the occurrences that
 * were missed, recording each as missed. Returns how many tasks moved on.
 * Works with the signed-in browser client, or server-side for one user.
 */
export async function rollMissed(
  client: SupabaseClient<Database>,
  clock: Clock,
  userId?: string,
): Promise<number> {
  let query = client
    .from("tasks")
    .select("id, deadline_date, deadline_time, series_base, task_series!inner(*)")
    .eq("completed", false)
    .eq("task_series.missed_policy", "skip")
    .eq("task_series.active", true)
    .lte("deadline_date", clock.today)
    .order("id")
    .limit(500);
  if (userId) query = query.eq("user_id", userId);

  const { data, error } = await query;
  if (error) throw error;

  let moved = 0;
  for (const task of data) {
    const plan = planMissed(task, task.task_series, clock);
    if (!plan) continue;
    const result = await client.rpc("advance_recurring_task", {
      p_task_id: task.id,
      p_outcome: "missed",
      p_dates: plan.missed,
      p_next_date: plan.next,
    });
    if (result.error) throw result.error;
    if (result.data) moved += 1;
  }
  return moved;
}
