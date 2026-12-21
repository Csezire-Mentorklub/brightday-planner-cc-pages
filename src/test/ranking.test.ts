import { describe, expect, it } from "vitest";

import {
  daysLeft,
  effectiveDuration,
  isOverdue,
  rankTasks,
  subtaskAfterTask,
  type RankableTask,
} from "@/lib/ranking";

function task(id: string, over: Partial<RankableTask>): RankableTask & { id: string } {
  return {
    id,
    importance: "medium",
    deadline_date: null,
    deadline_time: null,
    duration_minutes: null,
    ...over,
  };
}

describe("automatic ranking", () => {
  it("sorts by importance first", () => {
    const ranked = rankTasks([
      task("low", { importance: "low", deadline_date: "2027-01-01" }),
      task("high", { importance: "high" }),
      task("medium", { importance: "medium", deadline_date: "2027-01-01" }),
    ]);
    expect(ranked.map((t) => t.id)).toEqual(["high", "medium", "low"]);
  });

  it("sorts by nearest deadline within the same importance", () => {
    const ranked = rankTasks([
      task("later", { deadline_date: "2027-03-10" }),
      task("sooner", { deadline_date: "2027-03-02" }),
      task("same-day-morning", { deadline_date: "2027-03-10", deadline_time: "09:00" }),
    ]);
    expect(ranked.map((t) => t.id)).toEqual(["sooner", "same-day-morning", "later"]);
  });

  it("puts tasks without a deadline last within their importance level", () => {
    const ranked = rankTasks([
      task("high-none", { importance: "high" }),
      task("medium-dated", { deadline_date: "2027-03-02" }),
      task("high-dated", { importance: "high", deadline_date: "2030-01-01" }),
    ]);
    expect(ranked.map((t) => t.id)).toEqual(["high-dated", "high-none", "medium-dated"]);
  });

  it("breaks ties by longest duration", () => {
    const ranked = rankTasks([
      task("short", { deadline_date: "2027-03-02", duration_minutes: 30 }),
      task("long", { deadline_date: "2027-03-02", duration_minutes: 120 }),
      task("from-subtasks", {
        deadline_date: "2027-03-02",
        duration_minutes: 10,
        subtasks: [{ duration_minutes: 60 }, { duration_minutes: 30 }],
      }),
    ]);
    expect(ranked.map((t) => t.id)).toEqual(["long", "from-subtasks", "short"]);
  });
});

describe("task duration", () => {
  it("is the sum of subtask durations when any subtask has one", () => {
    expect(
      effectiveDuration(
        task("a", {
          duration_minutes: 500,
          subtasks: [{ duration_minutes: 20 }, { duration_minutes: null }, { duration_minutes: 45 }],
        }),
      ),
    ).toBe(65);
  });

  it("is the entered duration when no subtask has one", () => {
    expect(
      effectiveDuration(task("a", { duration_minutes: 90, subtasks: [{ duration_minutes: null }] })),
    ).toBe(90);
    expect(effectiveDuration(task("a", {}))).toBeNull();
  });
});

describe("overdue and countdown", () => {
  const now = new Date(2027, 2, 10, 12, 0);

  it("marks a date-only deadline overdue from the next day", () => {
    expect(isOverdue({ deadline_date: "2027-03-10", deadline_time: null }, now)).toBe(false);
    expect(isOverdue({ deadline_date: "2027-03-09", deadline_time: null }, now)).toBe(true);
  });

  it("marks a timed deadline overdue once the time has passed", () => {
    expect(isOverdue({ deadline_date: "2027-03-10", deadline_time: "11:59:00" }, now)).toBe(true);
    expect(isOverdue({ deadline_date: "2027-03-10", deadline_time: "12:30:00" }, now)).toBe(false);
  });

  it("never marks a task without a deadline overdue", () => {
    expect(isOverdue({ deadline_date: null, deadline_time: null }, now)).toBe(false);
  });

  it("counts calendar days left", () => {
    expect(daysLeft("2027-03-10", now)).toBe(0);
    expect(daysLeft("2027-03-15", now)).toBe(5);
    expect(daysLeft("2027-03-08", now)).toBe(-2);
  });
});

describe("subtask deadline warning", () => {
  const taskDeadline = { deadline_date: "2027-03-10", deadline_time: "10:00:00" };

  it("warns when the subtask is due on a later day", () => {
    expect(subtaskAfterTask({ deadline_date: "2027-03-11", deadline_time: null }, taskDeadline)).toBe(
      true,
    );
  });

  it("warns when it is due later on the same day", () => {
    expect(
      subtaskAfterTask({ deadline_date: "2027-03-10", deadline_time: "10:30" }, taskDeadline),
    ).toBe(true);
  });

  it("does not warn when it is due earlier, or when either has no deadline", () => {
    expect(subtaskAfterTask({ deadline_date: "2027-03-09", deadline_time: null }, taskDeadline)).toBe(
      false,
    );
    expect(subtaskAfterTask({ deadline_date: null, deadline_time: null }, taskDeadline)).toBe(false);
    expect(
      subtaskAfterTask(
        { deadline_date: "2027-03-11", deadline_time: null },
        { deadline_date: null, deadline_time: null },
      ),
    ).toBe(false);
  });
});
