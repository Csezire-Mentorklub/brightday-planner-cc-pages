import { describe, expect, it } from "vitest";

import {
  DEFAULT_AVAILABILITY,
  findConflicts,
  isOverloaded,
  layoutColumns,
  parseAvailability,
  plannedMinutesByDay,
  suggestPlan,
  type Availability,
  type PlanBlock,
  type PlanInput,
  type PlanTask,
} from "@/lib/planner";

// Monday 4 January 2027, 08:00 local time.
const NOW = new Date(2027, 0, 4, 8, 0);
const at = (day: number, h: number, m = 0) => new Date(2027, 0, day, h, m).getTime();

function task(id: string, over: Partial<PlanTask> = {}): PlanTask {
  return {
    id,
    title: id,
    importance: "medium",
    deadline_date: null,
    deadline_time: null,
    duration_minutes: 60,
    subtasks: [],
    ...over,
  };
}

function input(over: Partial<PlanInput>): PlanInput {
  return {
    tasks: [],
    blocks: [],
    events: [],
    availability: DEFAULT_AVAILABILITY, // Mon–Fri 09:00–17:00
    dailyMaxMinutes: 240,
    now: NOW,
    ...over,
  };
}

function block(id: string, start: number, end: number, task_id = "t"): PlanBlock {
  return { id, start, end, task_id, subtask_id: null };
}

describe("suggest a plan", () => {
  it("plans tasks in ranking order inside the available hours", () => {
    const plan = suggestPlan(
      input({
        tasks: [task("low", { importance: "low" }), task("high", { importance: "high" })],
      }),
    );
    expect(plan.suggestions.map((s) => [s.taskId, s.start, s.end])).toEqual([
      ["high", at(4, 9), at(4, 10)],
      ["low", at(4, 10), at(4, 11)],
    ]);
    expect(plan.unfit).toEqual([]);
  });

  it("avoids Google events and existing blocks", () => {
    const plan = suggestPlan(
      input({
        tasks: [task("a")],
        events: [{ start: at(4, 9), end: at(4, 10) }],
        blocks: [block("b", at(4, 10), at(4, 10, 30), "other")],
      }),
    );
    expect(plan.suggestions[0]).toMatchObject({ start: at(4, 10, 30), end: at(4, 11, 30) });
  });

  it("does not suggest a task that already has a planned block", () => {
    const plan = suggestPlan(input({ tasks: [task("t")], blocks: [block("b", at(4, 9), at(4, 10))] }));
    expect(plan.suggestions).toEqual([]);
  });

  it("splits a long task by subtask and skips finished or planned subtasks", () => {
    const sub = (id: string, minutes: number, done = false) => ({
      id,
      title: id,
      done,
      duration_minutes: minutes,
      deadline_date: null,
      deadline_time: null,
    });
    const plan = suggestPlan(
      input({
        tasks: [task("t", { subtasks: [sub("s1", 120), sub("s2", 180), sub("s3", 60, true), sub("s4", 30)] })],
        blocks: [{ id: "b", task_id: "t", subtask_id: "s4", start: at(4, 16), end: at(4, 16, 30) }],
      }),
    );
    expect(plan.suggestions.map((s) => [s.subtaskId, s.start, s.end])).toEqual([
      ["s1", at(4, 9), at(4, 11)],
      // Only 90 minutes of the 4-hour daily maximum are left on Monday.
      ["s2", at(5, 9), at(5, 12)],
    ]);
  });

  it("keeps each day within the daily maximum", () => {
    const plan = suggestPlan(
      input({ tasks: [task("a", { duration_minutes: 180 }), task("b", { duration_minutes: 120 })] }),
    );
    expect(plan.suggestions.map((s) => [s.taskId, s.start])).toEqual([
      ["a", at(4, 9)],
      ["b", at(5, 9)],
    ]);
  });

  it("splits a task without subtasks over several days when no single slot is long enough", () => {
    const plan = suggestPlan(input({ tasks: [task("big", { duration_minutes: 300 })] }));
    expect(plan.suggestions.map((s) => [s.start, s.end, s.part, s.parts])).toEqual([
      [at(4, 9), at(4, 13), 1, 2],
      [at(5, 9), at(5, 10), 2, 2],
    ]);
  });

  it("plans before the deadline", () => {
    const plan = suggestPlan(
      input({
        tasks: [task("due", { deadline_date: "2027-01-05", deadline_time: "10:00" })],
        events: [{ start: at(4, 9), end: at(4, 17) }],
      }),
    );
    expect(plan.suggestions[0]).toMatchObject({ start: at(5, 9), end: at(5, 10), late: false });
  });

  it("marks a task that cannot fit before its deadline as late", () => {
    const plan = suggestPlan(
      input({
        tasks: [task("tight", { deadline_date: "2027-01-04", deadline_time: "09:30" })],
      }),
    );
    expect(plan.suggestions).toHaveLength(1);
    expect(plan.suggestions[0]).toMatchObject({ taskId: "tight", late: true, start: at(4, 9) });
  });

  it("reports a task with no free time at all", () => {
    const none: Availability = DEFAULT_AVAILABILITY.map((d) => ({ ...d, on: false }));
    const plan = suggestPlan(input({ tasks: [task("x")], availability: none }));
    expect(plan.suggestions).toEqual([]);
    expect(plan.unfit).toEqual([{ taskId: "x", subtaskId: null, minutes: 60 }]);
  });

  it("starts no earlier than now, on a quarter hour", () => {
    const plan = suggestPlan(input({ tasks: [task("a")], now: new Date(2027, 0, 4, 10, 7) }));
    expect(plan.suggestions[0]?.start).toBe(at(4, 10, 15));
  });
});

describe("conflicts with new Google events", () => {
  it("flags an overlapped block and suggests a new slot", () => {
    const blocks = [block("b1", at(4, 9), at(4, 10)), block("b2", at(4, 10), at(4, 11), "u")];
    const conflicts = findConflicts({
      blocks,
      events: [{ start: at(4, 9, 30), end: at(4, 10) }],
      availability: DEFAULT_AVAILABILITY,
      dailyMaxMinutes: 240,
      now: NOW,
      deadlineOf: () => null,
    });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.block.id).toBe("b1");
    expect(conflicts[0]?.suggestion).toEqual({ start: at(4, 11), end: at(4, 12) });
  });

  it("ignores blocks that are already over", () => {
    const conflicts = findConflicts({
      blocks: [block("old", at(3, 9), at(3, 10))],
      events: [{ start: at(3, 9), end: at(3, 10) }],
      availability: DEFAULT_AVAILABILITY,
      dailyMaxMinutes: 240,
      now: NOW,
      deadlineOf: () => null,
    });
    expect(conflicts).toEqual([]);
  });
});

describe("daily load", () => {
  it("adds up planned time per day and warns above the maximum", () => {
    const load = plannedMinutesByDay([
      block("a", at(4, 9), at(4, 11)),
      block("b", at(4, 13), at(4, 15, 30)),
      block("c", at(5, 9), at(5, 10)),
    ]);
    expect(load.get("2027-01-04")).toBe(270);
    expect(load.get("2027-01-05")).toBe(60);
    expect(isOverloaded(270, 240)).toBe(true);
    expect(isOverloaded(240, 240)).toBe(false);
  });
});

describe("helpers", () => {
  it("falls back to the default hours for invalid stored values", () => {
    const parsed = parseAvailability([{ on: true, start: "10:00", end: "12:00" }, { on: true, start: "18:00", end: "09:00" }]);
    expect(parsed[0]).toEqual({ on: true, start: "10:00", end: "12:00" });
    expect(parsed[1]).toEqual(DEFAULT_AVAILABILITY[1]);
    expect(parsed).toHaveLength(7);
  });

  it("puts overlapping items side by side", () => {
    const layout = layoutColumns([
      { start: 0, end: 10 },
      { start: 5, end: 15 },
      { start: 20, end: 30 },
    ]);
    expect(layout).toEqual([
      { col: 0, cols: 2 },
      { col: 1, cols: 2 },
      { col: 0, cols: 1 },
    ]);
  });
});


describe("partial acceptance and all-day events", () => {
  it("suggests the remaining time after only part of a long task is accepted", () => {
    const plan = suggestPlan(input({ tasks: [task("t", { duration_minutes: 300 })], blocks: [block("b", at(4, 9), at(4, 13))] }));
    expect(plan.suggestions.map((s) => [s.start, s.end])).toEqual([[at(5, 9), at(5, 10)]]);
  });
  it("avoids the whole exclusive date range of an all-day Google event", () => {
    const plan = suggestPlan(input({ tasks: [task("t")], events: [{ start: at(4, 0), end: at(6, 0) }] }));
    expect(plan.suggestions[0]?.start).toBe(at(6, 9));
  });
  it("counts a block crossing midnight on both calendar days", () => {
    const load = plannedMinutesByDay([{ start: at(4, 23), end: at(5, 1) }]);
    expect(load.get("2027-01-04")).toBe(60);
    expect(load.get("2027-01-05")).toBe(60);
  });
});
