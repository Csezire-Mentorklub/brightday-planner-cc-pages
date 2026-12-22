// Pure rules for the notification center: which open tasks are worth a notice,
// and which of those the user has not seen yet.
import { daysLeft, deadlineMs, type Deadline } from "./ranking";

export type NoticeKind = "overdue" | "upcoming";

export interface Notice<T> {
  task: T;
  kind: NoticeKind;
  /** When the notice appeared: the deadline for overdue ones, the start of the day before for upcoming ones. */
  at: number;
}

/** Overdue tasks, and tasks due today or tomorrow. Newest first. */
export function buildNotices<T extends Deadline>(
  tasks: ReadonlyArray<T>,
  now: Date = new Date(),
): Notice<T>[] {
  const notices: Notice<T>[] = [];
  for (const task of tasks) {
    const ms = deadlineMs(task);
    if (ms === null || !task.deadline_date) continue;
    if (ms < now.getTime()) {
      notices.push({ task, kind: "overdue", at: ms });
    } else if (daysLeft(task.deadline_date, now) <= 1) {
      const [y = 1970, m = 1, d = 1] = task.deadline_date.split("-").map(Number);
      notices.push({ task, kind: "upcoming", at: new Date(y, m - 1, d - 1).getTime() });
    }
  }
  return notices.sort((a, b) => b.at - a.at);
}

/** A notice is unread when it appeared after the user last opened the notification center. */
export function isUnread(notice: Notice<unknown>, seenAt: string | null | undefined): boolean {
  return notice.at > (seenAt ? Date.parse(seenAt) : 0);
}

export function countUnread(
  notices: ReadonlyArray<Notice<unknown>>,
  seenAt: string | null | undefined,
): number {
  return notices.filter((n) => isUnread(n, seenAt)).length;
}
