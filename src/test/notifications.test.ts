import { describe, expect, it } from "vitest";

import { buildNotices, countUnread } from "@/lib/notifications";

const now = new Date(2027, 2, 10, 12, 0);
const tasks = [
  { id: "overdue", deadline_date: "2027-03-09", deadline_time: null },
  { id: "today", deadline_date: "2027-03-10", deadline_time: "18:00:00" },
  { id: "tomorrow", deadline_date: "2027-03-11", deadline_time: null },
  { id: "next-week", deadline_date: "2027-03-17", deadline_time: null },
  { id: "no-deadline", deadline_date: null, deadline_time: null },
];

describe("notification center", () => {
  it("lists overdue tasks and tasks due today or tomorrow", () => {
    const notices = buildNotices(tasks, now);
    expect(notices.map((n) => [n.task.id, n.kind])).toEqual([
      ["tomorrow", "upcoming"],
      ["overdue", "overdue"],
      ["today", "upcoming"],
    ]);
  });

  it("counts only notices that appeared after the center was last opened", () => {
    const notices = buildNotices(tasks, now);
    expect(countUnread(notices, null)).toBe(3);
    // Opened on the morning of the 9th: the overdue notice (end of the 9th) and
    // tomorrow's notice (start of the 10th) are new.
    expect(countUnread(notices, new Date(2027, 2, 9, 8, 0).toISOString())).toBe(2);
    expect(countUnread(notices, now.toISOString())).toBe(0);
  });
});
