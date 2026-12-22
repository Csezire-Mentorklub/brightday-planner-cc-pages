// Pure rules for repeating tasks: when the next occurrence falls, and which
// occurrences count as missed. Dates are "YYYY-MM-DD" strings.
import type { Deadline } from "./ranking";

export type Frequency = "daily" | "weekly" | "monthly" | "custom";
export type MissedPolicy = "stay" | "skip";

export interface RecurrenceRule {
  frequency: string;
  interval_days: number;
  /** 0 = Sunday ... 6 = Saturday */
  weekdays: number[];
  month_day: number | null;
  end_date: string | null;
  missed_policy: string;
  active: boolean;
}

/** The current date and time ("HH:MM") as the user sees them. */
export interface Clock {
  today: string;
  time: string;
}

function toUtc(date: string): Date {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmt(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fmt(d);
}

export function weekdayOf(date: string): number {
  return toUtc(date).getUTCDay();
}

export function dayOfMonth(date: string): number {
  return toUtc(date).getUTCDate();
}

/** Keep the monthly anchor when an edit does not move the usual deadline. */
export function monthlyRepeatDay(
  date: string,
  previousDate: string | null | undefined,
  previousRule: Pick<RecurrenceRule, "frequency" | "month_day"> | null,
  onlyThis: boolean,
): number {
  if (
    previousRule?.frequency === "monthly" &&
    previousRule.month_day !== null &&
    (onlyThis || date === previousDate)
  ) {
    return previousRule.month_day;
  }
  return dayOfMonth(date);
}

function step(rule: RecurrenceRule, after: string): string {
  switch (rule.frequency) {
    case "weekly": {
      for (let i = 1; i <= 7; i++) {
        const candidate = addDays(after, i);
        if (rule.weekdays.includes(weekdayOf(candidate))) return candidate;
      }
      return addDays(after, 7);
    }
    case "monthly": {
      const start = toUtc(after);
      const wanted = rule.month_day ?? start.getUTCDate();
      for (let k = 0; k <= 2; k++) {
        const y = start.getUTCFullYear();
        const m = start.getUTCMonth() + k;
        const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        const candidate = fmt(new Date(Date.UTC(y, m, Math.min(wanted, lastDay))));
        if (candidate > after) return candidate;
      }
      return addDays(after, 30);
    }
    case "custom":
      return addDays(after, Math.max(1, rule.interval_days));
    default:
      return addDays(after, 1);
  }
}

/** The first occurrence after the given date, or null when the repeat is off or has ended. */
export function nextOccurrence(rule: RecurrenceRule, after: string): string | null {
  if (!rule.active) return null;
  const next = step(rule, after);
  return rule.end_date && next > rule.end_date ? null : next;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export interface Occurrence extends Deadline {
  /** The usual values, kept when only this occurrence was changed. */
  series_base?: unknown;
}

/**
 * The occurrence that follows this one. It is counted from the usual date when this
 * occurrence was moved on its own, and is always later than the current date.
 */
export function nextAfter(rule: RecurrenceRule, task: Occurrence): string | null {
  if (!task.deadline_date) return null;
  const usual = record(task.series_base)["deadline_date"];
  let next = nextOccurrence(rule, typeof usual === "string" ? usual : task.deadline_date);
  while (next !== null && next <= task.deadline_date) next = nextOccurrence(rule, next);
  return next;
}

/** True once the deadline has passed. Without a time, from the following day. */
export function isPast(d: Deadline, clock: Clock): boolean {
  if (!d.deadline_date) return false;
  if (d.deadline_date !== clock.today) return d.deadline_date < clock.today;
  return d.deadline_time ? d.deadline_time.slice(0, 5) < clock.time : false;
}

/**
 * For "skip to the next one and record it as missed": the occurrence dates that
 * were missed, and the date the task moves on to. Null when nothing was missed,
 * or when the task stays overdue instead.
 */
export function planMissed(
  task: Occurrence,
  rule: RecurrenceRule,
  clock: Clock,
  max = 366,
): { missed: string[]; next: string } | null {
  if (!rule.active || rule.missed_policy !== "skip" || !task.deadline_date) return null;
  const base = record(task.series_base);
  const usualTime = "deadline_time" in base ? base["deadline_time"] : task.deadline_time;
  const laterTime = typeof usualTime === "string" ? usualTime : null;

  const missed: string[] = [];
  let current: Occurrence = task;
  while (missed.length < max && current.deadline_date && isPast(current, clock)) {
    const next = nextAfter(rule, current);
    if (!next) break;
    missed.push(current.deadline_date);
    current = { deadline_date: next, deadline_time: laterTime };
  }
  return missed.length > 0 && current.deadline_date
    ? { missed, next: current.deadline_date }
    : null;
}

/** The time zone itself when the runtime knows it, otherwise the fallback. */
export function safeTimeZone(timeZone: string | null | undefined, fallback = "Europe/Budapest") {
  if (!timeZone) return fallback;
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return timeZone;
  } catch {
    return fallback;
  }
}

/** The date and time right now: on this device, or in the given time zone. */
export function clockOf(now: Date = new Date(), timeZone?: string): Clock {
  const pad = (n: number) => String(n).padStart(2, "0");
  if (!timeZone) {
    return {
      today: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    };
  }
  const parts: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)) {
    parts[part.type] = part.value;
  }
  return {
    today: `${parts["year"]}-${parts["month"]}-${parts["day"]}`,
    time: `${parts["hour"]}:${parts["minute"]}`,
  };
}

/**
 * The user's clock when today's daily summary is due for them: their chosen hour
 * has come in their own time zone and today's has not gone out yet. Otherwise null.
 */
export function summaryDue(
  profile: { time_zone: string | null; digest_hour: number; digest_last_sent: string | null },
  now: Date,
): Clock | null {
  const clock = clockOf(now, safeTimeZone(profile.time_zone));
  if (Number(clock.time.slice(0, 2)) < profile.digest_hour) return null;
  if (profile.digest_last_sent !== null && profile.digest_last_sent >= clock.today) return null;
  return clock;
}
