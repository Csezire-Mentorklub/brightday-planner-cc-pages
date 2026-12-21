// Pure rules for ordering tasks, overdue marking, countdowns and durations.

export type Importance = "high" | "medium" | "low";

export interface Deadline {
  deadline_date: string | null; // "YYYY-MM-DD"
  deadline_time: string | null; // "HH:MM" or "HH:MM:SS"
}

export interface RankableTask extends Deadline {
  importance: string;
  duration_minutes: number | null;
  subtasks?: ReadonlyArray<{ duration_minutes: number | null }>;
}

const IMPORTANCE_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

function parts(date: string): [number, number, number] {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return [y, m - 1, d];
}

/** The moment a deadline passes, in local time. Without a time, the end of that day. */
export function deadlineMs(d: Deadline): number | null {
  if (!d.deadline_date) return null;
  const [y, m, day] = parts(d.deadline_date);
  if (d.deadline_time) {
    const [hh = 0, mm = 0] = d.deadline_time.split(":").map(Number);
    return new Date(y, m, day, hh, mm, 0, 0).getTime();
  }
  return new Date(y, m, day, 23, 59, 59, 999).getTime();
}

export function isOverdue(d: Deadline, now: Date = new Date()): boolean {
  const ms = deadlineMs(d);
  return ms !== null && ms < now.getTime();
}

/** Whole calendar days from today to the deadline date (0 = today, negative = past). */
export function daysLeft(date: string, now: Date = new Date()): number {
  const [y, m, d] = parts(date);
  const target = Date.UTC(y, m, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

/** If any subtask has a duration, the task's duration is their sum; otherwise the entered one. */
export function effectiveDuration(task: RankableTask): number | null {
  const withDuration = (task.subtasks ?? []).filter((s) => s.duration_minutes !== null);
  if (withDuration.length > 0) {
    return withDuration.reduce((sum, s) => sum + (s.duration_minutes ?? 0), 0);
  }
  return task.duration_minutes;
}

export function durationFromSubtasks(task: RankableTask): boolean {
  return (task.subtasks ?? []).some((s) => s.duration_minutes !== null);
}

/** Importance, then nearest deadline (no deadline last), then longest duration. */
export function compareTasks(a: RankableTask, b: RankableTask): number {
  const ia = IMPORTANCE_ORDER[a.importance] ?? 1;
  const ib = IMPORTANCE_ORDER[b.importance] ?? 1;
  if (ia !== ib) return ia - ib;

  const da = deadlineMs(a);
  const db = deadlineMs(b);
  if (da !== db) {
    if (da === null) return 1;
    if (db === null) return -1;
    return da - db;
  }

  return (effectiveDuration(b) ?? 0) - (effectiveDuration(a) ?? 0);
}

export function rankTasks<T extends RankableTask>(tasks: ReadonlyArray<T>): T[] {
  return [...tasks].sort(compareTasks);
}

/**
 * True when a subtask is due later than its task. On the same day, times are only
 * compared when both have one.
 */
export function subtaskAfterTask(sub: Deadline, task: Deadline): boolean {
  if (!sub.deadline_date || !task.deadline_date) return false;
  if (sub.deadline_date !== task.deadline_date) return sub.deadline_date > task.deadline_date;
  if (sub.deadline_time && task.deadline_time) {
    return sub.deadline_time.slice(0, 5) > task.deadline_time.slice(0, 5);
  }
  return false;
}
