import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

import { nextAfter } from "./recurrence";

export type ListRow = Tables<"lists">;
export type TaskRow = Tables<"tasks">;
export type SubtaskRow = Tables<"subtasks">;
export type SeriesRow = Tables<"task_series">;
export type OccurrenceRow = Pick<Tables<"task_occurrences">, "id" | "due_date" | "status">;
export type TaskWithSubtasks = TaskRow & { subtasks: SubtaskRow[]; task_series: SeriesRow | null };
export type OpenTaskSummary = Pick<
  TaskRow,
  "id" | "list_id" | "title" | "deadline_date" | "deadline_time"
>;

const PAGE = 1000;

/** Reads every matching row, page by page (each response is capped). */
async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

export const listsQuery = queryOptions({
  queryKey: ["todo", "lists"],
  queryFn: () =>
    fetchAll<ListRow>((from, to) =>
      supabase.from("lists").select("*").order("position").order("id").range(from, to),
    ),
});

export const openTasksQuery = queryOptions({
  queryKey: ["todo", "open-tasks"],
  queryFn: () =>
    fetchAll<OpenTaskSummary>((from, to) =>
      supabase
        .from("tasks")
        .select("id, list_id, title, deadline_date, deadline_time")
        .eq("completed", false)
        .order("id")
        .range(from, to),
    ),
});

export const listTasksQuery = (listId: string) =>
  queryOptions({
    queryKey: ["todo", "list-tasks", listId],
    queryFn: async () => {
      const tasks = await fetchAll<TaskWithSubtasks>((from, to) =>
        supabase
          .from("tasks")
          .select("*, subtasks(*), task_series(*)")
          .eq("list_id", listId)
          .order("id")
          .range(from, to),
      );
      for (const task of tasks) {
        task.subtasks.sort(
          (a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at),
        );
      }
      return tasks;
    },
  });

export const profileQuery = queryOptions({
  queryKey: ["todo", "profile"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "id, plan, language, last_list_id, time_zone, digest_enabled, digest_hour, notifications_seen_at, availability, daily_max_minutes",
      )
      .maybeSingle();
    if (error) throw error;
    return data;
  },
});

/** Completed, skipped and missed occurrences of a repeating task, newest first. */
export const seriesHistoryQuery = (seriesId: string) =>
  queryOptions({
    queryKey: ["todo", "history", seriesId],
    queryFn: async (): Promise<OccurrenceRow[]> => {
      const { data, error } = await supabase
        .from("task_occurrences")
        .select("id, due_date, status")
        .eq("series_id", seriesId)
        .order("due_date", { ascending: false })
        .order("id")
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

function check({ error }: { error: unknown }) {
  if (error) throw error;
}

// Lists
export async function createList(input: Pick<TablesInsert<"lists">, "name" | "color" | "icon" | "position">) {
  check(await supabase.from("lists").insert(input));
}
export async function updateList(input: { id: string; patch: TablesUpdate<"lists"> }) {
  check(await supabase.from("lists").update(input.patch).eq("id", input.id));
}
export async function deleteList(id: string) {
  check(await supabase.from("lists").delete().eq("id", id));
}
export async function reorderLists(orderedIds: string[]) {
  const results = await Promise.all(
    orderedIds.map((id, position) => supabase.from("lists").update({ position }).eq("id", id)),
  );
  results.forEach(check);
}

// Tasks
export type TaskInput = Pick<
  TablesInsert<"tasks">,
  | "title"
  | "list_id"
  | "importance"
  | "deadline_date"
  | "deadline_time"
  | "duration_minutes"
  | "notes"
  | "type"
>;

export type SeriesInput = Pick<
  TablesInsert<"task_series">,
  "frequency" | "interval_days" | "weekdays" | "month_day" | "end_date" | "missed_policy"
>;

/** "this": only this occurrence changes; "all": this and all future ones. */
export type EditScope = "this" | "all";

const TASK_FIELDS = [
  "title",
  "list_id",
  "importance",
  "deadline_date",
  "deadline_time",
  "duration_minutes",
  "notes",
  "type",
] as const;

function sameValue(key: (typeof TASK_FIELDS)[number], a: unknown, b: unknown): boolean {
  if (key === "deadline_time" && typeof a === "string" && typeof b === "string") {
    return a.slice(0, 5) === b.slice(0, 5);
  }
  return (a ?? null) === (b ?? null);
}

/** The task fields an edit would change, with their new values. */
export function changedTaskFields(task: TaskRow, input: TaskInput): Record<string, Json> {
  const changed: Record<string, Json> = {};
  for (const key of TASK_FIELDS) {
    if (!sameValue(key, task[key], input[key])) changed[key] = input[key] ?? null;
  }
  return changed;
}

async function insertSeries(repeat: SeriesInput): Promise<string> {
  const { data, error } = await supabase.from("task_series").insert(repeat).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function createTask(input: { task: TaskInput; repeat: SeriesInput | null }) {
  const series_id = input.repeat ? await insertSeries(input.repeat) : null;
  check(await supabase.from("tasks").insert({ ...input.task, series_id }));
  // Remember the list for the next quick add; not worth failing the save over.
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    await supabase
      .from("profiles")
      .update({ last_list_id: input.task.list_id })
      .eq("id", data.user.id);
  }
}

export async function updateTask(input: {
  task: TaskWithSubtasks;
  patch: TaskInput;
  repeat: SeriesInput | null;
  scope: EditScope | null;
}) {
  const { task, repeat, scope } = input;
  const patch: TablesUpdate<"tasks"> = { ...input.patch };
  const series = task.task_series;

  if (repeat) {
    if (series) {
      check(await supabase.from("task_series").update({ ...repeat, active: true }).eq("id", series.id));
    } else {
      patch.series_id = await insertSeries(repeat);
    }
  } else if (series?.active) {
    check(await supabase.from("task_series").update({ active: false }).eq("id", series.id));
  }

  if (!repeat) {
    patch.series_base = null;
  } else if (scope === "this") {
    // Keep the usual values so the next occurrence goes back to them.
    if (task.series_base === null) {
      const usual: Record<string, Json> = {};
      for (const key of TASK_FIELDS) usual[key] = task[key];
      patch.series_base = usual;
    }
  } else if (scope === "all" && task.series_base !== null && typeof task.series_base === "object") {
    patch.series_base = { ...task.series_base, ...changedTaskFields(task, input.patch) };
  }

  check(await supabase.from("tasks").update(patch).eq("id", task.id));
}

async function advance(task: TaskWithSubtasks, outcome: "completed" | "skipped", next: string | null) {
  if (!task.deadline_date) return;
  check(
    await supabase.rpc("advance_recurring_task", {
      p_task_id: task.id,
      p_outcome: outcome,
      p_dates: [task.deadline_date],
      // The generated type has no null here, but "no next occurrence" is a valid value.
      p_next_date: next as string,
    }),
  );
}

export async function setTaskCompleted(input: { task: TaskWithSubtasks; completed: boolean }) {
  const { task, completed } = input;
  if (completed && task.task_series && task.deadline_date) {
    // Records the occurrence and creates the next one, with its subtasks unchecked.
    await advance(task, "completed", nextAfter(task.task_series, task));
    return;
  }
  check(
    await supabase
      .from("tasks")
      .update({ completed, completed_at: completed ? new Date().toISOString() : null })
      .eq("id", task.id),
  );
  if (!completed && task.series_id) {
    check(
      await supabase
        .from("task_occurrences")
        .delete()
        .eq("task_id", task.id)
        .eq("status", "completed"),
    );
  }
}

/** Records this occurrence as skipped and moves the task on to the next one. */
export async function skipOccurrence(task: TaskWithSubtasks) {
  const next = task.task_series ? nextAfter(task.task_series, task) : null;
  if (!next) throw new Error("No next occurrence to skip to");
  await advance(task, "skipped", next);
}
export async function deleteTask(id: string) {
  check(await supabase.from("tasks").delete().eq("id", id));
}

// Subtasks
export async function createSubtask(input: Pick<TablesInsert<"subtasks">, "task_id" | "title" | "position">) {
  check(await supabase.from("subtasks").insert(input));
}
export async function updateSubtask(input: { id: string; patch: TablesUpdate<"subtasks"> }) {
  check(await supabase.from("subtasks").update(input.patch).eq("id", input.id));
}
export async function deleteSubtask(id: string) {
  check(await supabase.from("subtasks").delete().eq("id", id));
}

export async function updateProfile(
  patch: Pick<
    TablesUpdate<"profiles">,
    | "time_zone"
    | "digest_enabled"
    | "digest_hour"
    | "notifications_seen_at"
    | "availability"
    | "daily_max_minutes"
  >,
) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  check(await supabase.from("profiles").update(patch).eq("id", data.user.id));
}

export async function saveLanguage(language: "hu" | "en") {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  check(await supabase.from("profiles").update({ language }).eq("id", data.user.id));
}

// Calendar: planned time blocks
export type BlockRow = Tables<"time_blocks"> & {
  tasks: Pick<
    TaskRow,
    "id" | "title" | "list_id" | "completed" | "deadline_date" | "deadline_time"
  > | null;
  subtasks: Pick<SubtaskRow, "title" | "deadline_date" | "deadline_time"> | null;
};

const BLOCK_SELECT =
  "*, tasks(id, title, list_id, completed, deadline_date, deadline_time), subtasks(title, deadline_date, deadline_time)";

/** Planned blocks that touch the time between two moments. */
export const blocksQuery = (fromIso: string, toIso: string) =>
  queryOptions({
    queryKey: ["todo", "blocks", fromIso, toIso],
    queryFn: () =>
      fetchAll<BlockRow>((from, to) =>
        supabase
          .from("time_blocks")
          .select(BLOCK_SELECT)
          .gte("end_at", fromIso)
          .lt("start_at", toIso)
          .order("start_at")
          .order("id")
          .range(from, to),
      ),
  });

/** Every planned block from a moment on; what the plan suggestions work around. */
export const upcomingBlocksQuery = (fromIso: string) =>
  queryOptions({
    queryKey: ["todo", "blocks", "from", fromIso],
    queryFn: () =>
      fetchAll<BlockRow>((from, to) =>
        supabase
          .from("time_blocks")
          .select(BLOCK_SELECT)
          .gte("end_at", fromIso)
          .order("start_at")
          .order("id")
          .range(from, to),
      ),
  });

/** All open tasks with their subtasks, for plan suggestions. */
export const planTasksQuery = queryOptions({
  queryKey: ["todo", "plan-tasks"],
  queryFn: async () => {
    const tasks = await fetchAll<TaskRow & { subtasks: SubtaskRow[] }>((from, to) =>
      supabase
        .from("tasks")
        .select("*, subtasks(*)")
        .eq("completed", false)
        .order("id")
        .range(from, to),
    );
    for (const task of tasks) {
      task.subtasks.sort(
        (a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at),
      );
    }
    return tasks;
  },
});

export type BlockInput = Pick<
  TablesInsert<"time_blocks">,
  "task_id" | "subtask_id" | "start_at" | "end_at" | "google_conflict_at"
>;

export async function createBlocks(blocks: BlockInput[]) {
  if (blocks.length === 0) return;
  check(await supabase.from("time_blocks").insert(blocks));
}
export async function moveBlock(input: {
  id: string;
  start_at: string;
  end_at: string;
  /** When the new time knowingly overlaps a Google Calendar event; null when it does not. */
  google_conflict_at: string | null;
}) {
  check(
    await supabase
      .from("time_blocks")
      .update({
        start_at: input.start_at,
        end_at: input.end_at,
        google_conflict_at: input.google_conflict_at,
      })
      .eq("id", input.id),
  );
}
export async function deleteBlock(id: string) {
  check(await supabase.from("time_blocks").delete().eq("id", id));
}
