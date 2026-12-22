import { describe, expect, it } from "vitest";

import {
  clockOf,
  isPast,
  monthlyRepeatDay,
  nextAfter,
  nextOccurrence,
  planMissed,
  type RecurrenceRule,
} from "@/lib/recurrence";

function rule(over: Partial<RecurrenceRule>): RecurrenceRule {
  return {
    frequency: "daily",
    interval_days: 1,
    weekdays: [],
    month_day: null,
    end_date: null,
    missed_policy: "stay",
    active: true,
    ...over,
  };
}

describe("next occurrence", () => {
  it("repeats daily", () => {
    expect(nextOccurrence(rule({}), "2027-02-28")).toBe("2027-03-01");
  });

  it("repeats weekly on the chosen weekdays", () => {
    // 2027-03-01 is a Monday; chosen days are Monday (1) and Thursday (4).
    const weekly = rule({ frequency: "weekly", weekdays: [1, 4] });
    expect(nextOccurrence(weekly, "2027-03-01")).toBe("2027-03-04");
    expect(nextOccurrence(weekly, "2027-03-04")).toBe("2027-03-08");
  });

  it("repeats monthly on the same day, using the last day in shorter months", () => {
    const monthly = rule({ frequency: "monthly", month_day: 31 });
    expect(nextOccurrence(monthly, "2027-01-31")).toBe("2027-02-28");
    expect(nextOccurrence(monthly, "2027-02-28")).toBe("2027-03-31");
    expect(nextOccurrence(rule({ frequency: "monthly", month_day: 15 }), "2027-12-15")).toBe(
      "2028-01-15",
    );
  });

  it("repeats at a custom interval", () => {
    expect(nextOccurrence(rule({ frequency: "custom", interval_days: 3 }), "2027-03-30")).toBe(
      "2027-04-02",
    );
  });

  it("stops after the end date", () => {
    const ending = rule({ end_date: "2027-03-02" });
    expect(nextOccurrence(ending, "2027-03-01")).toBe("2027-03-02");
    expect(nextOccurrence(ending, "2027-03-02")).toBeNull();
  });

  it("counts from the usual date when only this occurrence was moved", () => {
    const every10 = rule({ frequency: "custom", interval_days: 10 });
    expect(
      nextAfter(every10, {
        deadline_date: "2027-03-03",
        deadline_time: null,
        series_base: { deadline_date: "2027-03-01" },
      }),
    ).toBe("2027-03-11");
  });
});

describe("monthly repeat edits", () => {
  const monthly = rule({ frequency: "monthly", month_day: 31 });

  it("keeps the original day after renaming a short-month occurrence for all future ones", () => {
    const month_day = monthlyRepeatDay("2027-02-28", "2027-02-28", monthly, false);
    expect(month_day).toBe(31);
    expect(nextOccurrence({ ...monthly, month_day }, "2027-02-28")).toBe("2027-03-31");
  });

  it("uses the new day when the deadline is moved for all future ones", () => {
    expect(monthlyRepeatDay("2027-02-20", "2027-02-28", monthly, false)).toBe(20);
  });

  it("keeps the usual day when only this occurrence is moved", () => {
    expect(monthlyRepeatDay("2027-02-20", "2027-02-28", monthly, true)).toBe(31);
  });

  it("takes the deadline day when switching from another frequency to monthly", () => {
    expect(monthlyRepeatDay("2027-02-20", "2027-02-20", rule({}), false)).toBe(20);
  });
});

describe("missed occurrences", () => {
  const clock = { today: "2027-03-10", time: "12:00" };
  const task = { deadline_date: "2027-03-07", deadline_time: null };

  it("stay overdue: nothing is skipped", () => {
    expect(planMissed(task, rule({ missed_policy: "stay" }), clock)).toBeNull();
  });

  it("skip: records each missed occurrence and moves to the next open one", () => {
    expect(planMissed(task, rule({ missed_policy: "skip" }), clock)).toEqual({
      missed: ["2027-03-07", "2027-03-08", "2027-03-09"],
      next: "2027-03-10",
    });
  });

  it("skip: a timed occurrence is missed once its time has passed", () => {
    const timed = { deadline_date: "2027-03-10", deadline_time: "09:00:00" };
    expect(planMissed(timed, rule({ missed_policy: "skip" }), clock)).toEqual({
      missed: ["2027-03-10"],
      next: "2027-03-11",
    });
    expect(
      planMissed({ ...timed, deadline_time: "18:00:00" }, rule({ missed_policy: "skip" }), clock),
    ).toBeNull();
  });

  it("skip: the last occurrence stays when there is no next one", () => {
    expect(
      planMissed(task, rule({ missed_policy: "skip", end_date: "2027-03-07" }), clock),
    ).toBeNull();
  });
});

describe("clock", () => {
  it("reads the date and time in the user's time zone", () => {
    const now = new Date("2027-03-10T23:30:00Z");
    expect(clockOf(now, "Europe/Budapest")).toEqual({ today: "2027-03-11", time: "00:30" });
    expect(clockOf(now, "America/New_York")).toEqual({ today: "2027-03-10", time: "18:30" });
  });

  it("treats a date-only deadline as past from the next day", () => {
    const clock = { today: "2027-03-10", time: "12:00" };
    expect(isPast({ deadline_date: "2027-03-10", deadline_time: null }, clock)).toBe(false);
    expect(isPast({ deadline_date: "2027-03-09", deadline_time: null }, clock)).toBe(true);
  });
});
