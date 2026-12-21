import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

export type ListRow = Tables<"lists">;
export type TaskRow = Tables<"tasks">;
export type SubtaskRow = Tables<"subtasks">;
export type TaskWithSubtasks = TaskRow & { subtasks: SubtaskRow[] };
export type OpenTaskSummary = Pick<TaskRow, "id" | "list_id" | "deadline_date" | "deadline_time">;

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
        .select("id, list_id, deadline_date, deadline_time")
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
          .select("*, subtasks(*)")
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
      .select("id, plan, language, last_list_id")
      .maybeSingle();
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

export async function createTask(input: TaskInput) {
  check(await supabase.from("tasks").insert(input));
  // Remember the list for the next quick add; not worth failing the save over.
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    await supabase.from("profiles").update({ last_list_id: input.list_id }).eq("id", data.user.id);
  }
}
export async function updateTask(input: { id: string; patch: TablesUpdate<"tasks"> }) {
  check(await supabase.from("tasks").update(input.patch).eq("id", input.id));
}
export async function setTaskCompleted(input: { id: string; completed: boolean }) {
  check(
    await supabase
      .from("tasks")
      .update({
        completed: input.completed,
        completed_at: input.completed ? new Date().toISOString() : null,
      })
      .eq("id", input.id),
  );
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

export async function saveLanguage(language: "hu" | "en") {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  check(await supabase.from("profiles").update({ language }).eq("id", data.user.id));
}
