// Pure rules for time planning: where unscheduled tasks fit, which planned blocks
// clash with calendar events, and how full each day is. Times are local, in milliseconds.
import { deadlineMs, rankTasks, type Deadline } from "./ranking";

export interface DayHours {
  on: boolean;
  start: string; // "HH:MM"
  end: string;
}
/** Available hours per weekday, index 0 = Sunday ... 6 = Saturday. */
export type Availability = DayHours[];

export interface Interval {
  start: number;
  end: number;
}

export interface PlanBlock extends Interval {
  id: string;
  task_id: string;
  subtask_id: string | null;
}

export interface PlanSubtask extends Deadline {
  id: string;
  title: string;
  done: boolean;
  duration_minutes: number | null;
}

export interface PlanTask extends Deadline {
  id: string;
  title: string;
  importance: string;
  duration_minutes: number | null;
  subtasks: PlanSubtask[];
}

export interface Suggestion extends Interval {
  key: string;
  taskId: string;
  subtaskId: string | null;
  /** True when the slot is after the deadline because nothing earlier was free. */
  late: boolean;
  part: number;
  parts: number;
}

/** A task (or subtask) with no free time at all in the planning window. */
export interface Unfit {
  taskId: string;
  subtaskId: string | null;
  minutes: number;
}

export interface Plan {
  suggestions: Suggestion[];
  unfit: Unfit[];
}

const MIN = 60_000;
const STEP = 15 * MIN;
const DAY = 86_400_000;
const MIN_PIECE = 30;
/** Tasks without a duration are planned as half an hour. */
export const DEFAULT_UNIT_MINUTES = 30;
/** Tasks without a deadline, and late ones, are planned within this many days. */
export const HORIZON_DAYS = 14;
/** Deadlines further away than this are planned as if they were this far away. */
export const MAX_PLAN_DAYS = 30;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_AVAILABILITY: Availability = Array.from({ length: 7 }, (_, day) => ({
  on: day >= 1 && day <= 5,
  start: "09:00",
  end: "17:00",
}));

/** Reads the stored available hours, falling back to the default for anything invalid. */
export function parseAvailability(value: unknown): Availability {
  const list: unknown[] = Array.isArray(value) ? value : [];
  return DEFAULT_AVAILABILITY.map((fallback, day) => {
    const raw = list[day];
    if (!raw || typeof raw !== "object") return fallback;
    const record = raw as Record<string, unknown>;
    const start = record["start"];
    const end = record["end"];
    if (typeof start !== "string" || typeof end !== "string") return fallback;
    if (!TIME.test(start) || !TIME.test(end) || start >= end) return fallback;
    return { on: record["on"] === true, start, end };
  });
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** The local calendar day of a moment, as "YYYY-MM-DD". */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function startOfDay(ms: number): Date {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDaysTo(day: Date, days: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
}

export function atTime(day: Date, hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
}

export function minutesOf(interval: Interval): number {
  return Math.round((interval.end - interval.start) / MIN);
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Planned minutes per local day ("YYYY-MM-DD"); a block counts on the day it starts. */
export function plannedMinutesByDay(blocks: ReadonlyArray<Interval>): Map<string, number> {
  const load = new Map<string, number>();
  for (const block of blocks) {
    let cursor = block.start;
    while (cursor < block.end) {
      const end = Math.min(block.end, addDaysTo(startOfDay(cursor), 1).getTime());
      const key = dayKey(cursor);
      load.set(key, (load.get(key) ?? 0) + (end - cursor) / MIN);
      cursor = end;
    }
  }
  return load;
}

export function isOverloaded(minutes: number, dailyMaxMinutes: number): boolean {
  return minutes > dailyMaxMinutes;
}

interface State {
  busy: Interval[];
  load: Map<string, number>;
  availability: Availability;
  dailyMax: number;
  now: number;
}

function ceilStep(ms: number): number {
  return Math.ceil(ms / STEP) * STEP;
}

/** Free stretches inside a day's available hours, from now on. */
function gapsOn(day: Date, s: State): Interval[] {
  const hours = s.availability[day.getDay()];
  if (!hours?.on) return [];
  let start = Math.max(atTime(day, hours.start), ceilStep(s.now));
  const end = atTime(day, hours.end);
  const gaps: Interval[] = [];
  const busy = s.busy
    .filter((b) => b.end > start && b.start < end)
    .sort((a, b) => a.start - b.start);
  for (const b of busy) {
    if (b.start > start) gaps.push({ start, end: Math.min(b.start, end) });
    start = Math.max(start, ceilStep(b.end));
  }
  if (start < end) gaps.push({ start, end });
  return gaps.filter((g) => g.end - g.start >= STEP);
}

function daysUntil(until: number, s: State): Date[] {
  const first = startOfDay(s.now);
  const days: Date[] = [];
  for (let i = 0; i <= MAX_PLAN_DAYS + 1; i++) {
    const day = addDaysTo(first, i);
    if (day.getTime() > until) break;
    days.push(day);
  }
  return days;
}

function windowEnd(limit: number | null, s: State): number {
  return Math.min(limit ?? s.now + HORIZON_DAYS * DAY, s.now + MAX_PLAN_DAYS * DAY);
}

/** The earliest single slot of this length that ends by the limit. */
function placeWhole(minutes: number, limit: number | null, s: State): Interval | null {
  const until = windowEnd(limit, s);
  for (const day of daysUntil(until, s)) {
    const room = s.dailyMax - (s.load.get(dayKey(day.getTime())) ?? 0);
    if (room < minutes) continue;
    for (const gap of gapsOn(day, s)) {
      const end = gap.start + minutes * MIN;
      if (end <= gap.end && end <= until) return { start: gap.start, end };
    }
  }
  return null;
}

/** Several shorter slots that add up to this length, when no single slot is free. */
function placeSplit(minutes: number, limit: number | null, s: State): Interval[] | null {
  const until = windowEnd(limit, s);
  let remaining = minutes;
  const pieces: Interval[] = [];
  for (const day of daysUntil(until, s)) {
    let room = s.dailyMax - (s.load.get(dayKey(day.getTime())) ?? 0);
    for (const gap of gapsOn(day, s)) {
      if (remaining <= 0) break;
      const free = Math.floor((Math.min(gap.end, until) - gap.start) / MIN);
      const most = Math.min(free, room, remaining);
      const take = most === remaining ? most : Math.floor(most / 15) * 15;
      if (take <= 0 || take < Math.min(MIN_PIECE, remaining)) continue;
      pieces.push({ start: gap.start, end: gap.start + take * MIN });
      remaining -= take;
      room -= take;
    }
    if (remaining <= 0) break;
  }
  return remaining <= 0 ? pieces : null;
}

function place(minutes: number, limit: number | null, s: State): Interval[] | null {
  const whole = placeWhole(minutes, limit, s);
  return whole ? [whole] : placeSplit(minutes, limit, s);
}

function commit(pieces: ReadonlyArray<Interval>, s: State) {
  for (const piece of pieces) {
    s.busy.push(piece);
    const key = dayKey(piece.start);
    s.load.set(key, (s.load.get(key) ?? 0) + minutesOf(piece));
  }
}

interface Unit {
  taskId: string;
  subtaskId: string | null;
  minutes: number;
  deadline: number | null;
}

function earlier(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

/**
 * What is still to be planned for a task. A task whose subtasks have durations is
 * planned subtask by subtask; any other task is one piece of work.
 */
export function unitsOf(task: PlanTask, blocks: ReadonlyArray<PlanBlock>): Unit[] {
  const mine = blocks.filter((b) => b.task_id === task.id);
  const taskDeadline = deadlineMs(task);
  const timed = task.subtasks.filter((s) => s.duration_minutes !== null);
  if (timed.length > 0) {
    if (mine.some((b) => b.subtask_id === null)) return [];
    return timed
      .filter((s) => !s.done && (s.duration_minutes ?? 0) > 0)
      .map((s) => ({
        taskId: task.id,
        subtaskId: s.id,
        minutes: Math.max(0, (s.duration_minutes ?? 0) - mine.filter((b) => b.subtask_id === s.id).reduce((sum, b) => sum + minutesOf(b), 0)),
        deadline: earlier(deadlineMs(s), taskDeadline),
      })).filter((unit) => unit.minutes > 0);
  }
  const duration =
    task.duration_minutes !== null && task.duration_minutes > 0
      ? task.duration_minutes
      : DEFAULT_UNIT_MINUTES;
  const minutes = Math.max(0, duration - mine.reduce((sum, b) => sum + minutesOf(b), 0));
  return minutes > 0 ? [{ taskId: task.id, subtaskId: null, minutes, deadline: taskDeadline }] : [];
}

export interface PlanInput {
  /** Open tasks; they are planned in ranking order. */
  tasks: ReadonlyArray<PlanTask>;
  blocks: ReadonlyArray<PlanBlock>;
  /** Busy times from the connected calendar. */
  events: ReadonlyArray<Interval>;
  availability: Availability;
  dailyMaxMinutes: number;
  now: Date;
}

/** Proposes slots for everything that has no planned time yet. Saves nothing. */
export function suggestPlan(input: PlanInput): Plan {
  const s: State = {
    busy: [...input.events, ...input.blocks].map(({ start, end }) => ({ start, end })),
    load: plannedMinutesByDay(input.blocks),
    availability: input.availability,
    dailyMax: input.dailyMaxMinutes,
    now: input.now.getTime(),
  };
  const plan: Plan = { suggestions: [], unfit: [] };

  for (const task of rankTasks(input.tasks)) {
    for (const unit of unitsOf(task, input.blocks)) {
      let late = false;
      let pieces =
        unit.deadline !== null && unit.deadline <= s.now
          ? null
          : place(unit.minutes, unit.deadline, s);
      if (!pieces && unit.deadline !== null) {
        late = true;
        pieces = place(unit.minutes, null, s);
      }
      if (!pieces) {
        plan.unfit.push({ taskId: unit.taskId, subtaskId: unit.subtaskId, minutes: unit.minutes });
        continue;
      }
      commit(pieces, s);
      pieces.forEach((piece, index) => {
        plan.suggestions.push({
          ...piece,
          key: `${unit.taskId}:${unit.subtaskId ?? ""}:${index}`,
          taskId: unit.taskId,
          subtaskId: unit.subtaskId,
          late,
          part: index + 1,
          parts: pieces.length,
        });
      });
    }
  }
  plan.suggestions.sort((a, b) => a.start - b.start);
  return plan;
}

export interface Conflict<B, E> {
  block: B;
  event: E;
  /** A free slot of the same length, or null when there is none. */
  suggestion: Interval | null;
}

/** The earliest free slot of a length, before the deadline when possible. */
export function findFreeSlot(input: {
  minutes: number;
  deadline: number | null;
  /** Other planned blocks: they are busy and count towards the daily maximum. */
  blocks: ReadonlyArray<Interval>;
  events: ReadonlyArray<Interval>;
  availability: Availability;
  dailyMaxMinutes: number;
  now: Date;
}): Interval | null {
  const now = input.now.getTime();
  const s: State = {
    busy: [...input.events, ...input.blocks].map(({ start, end }) => ({ start, end })),
    load: plannedMinutesByDay(input.blocks),
    availability: input.availability,
    dailyMax: input.dailyMaxMinutes,
    now,
  };
  return (
    (input.deadline !== null && input.deadline > now
      ? placeWhole(input.minutes, input.deadline, s)
      : null) ?? placeWhole(input.minutes, null, s)
  );
}

/** Planned blocks that a calendar event now overlaps, each with a new slot to move to. */
export function findConflicts<B extends PlanBlock, E extends Interval>(input: {
  blocks: ReadonlyArray<B>;
  events: ReadonlyArray<E>;
  availability: Availability;
  dailyMaxMinutes: number;
  now: Date;
  deadlineOf: (block: B) => number | null;
}): Conflict<B, E>[] {
  const now = input.now.getTime();
  const conflicts: Conflict<B, E>[] = [];
  for (const block of input.blocks) {
    if (block.end <= now) continue;
    const event = input.events.find((e) => overlaps(e, block));
    if (!event) continue;
    const suggestion = findFreeSlot({
      minutes: minutesOf(block),
      deadline: input.deadlineOf(block),
      blocks: input.blocks.filter((b) => b.id !== block.id),
      events: input.events,
      availability: input.availability,
      dailyMaxMinutes: input.dailyMaxMinutes,
      now: input.now,
    });
    conflicts.push({ block, event, suggestion });
  }
  return conflicts;
}

/** Side-by-side columns for items that overlap in a day view. Same order as the input. */
export function layoutColumns(items: ReadonlyArray<Interval>): { col: number; cols: number }[] {
  const result: { col: number; cols: number }[] = items.map(() => ({ col: 0, cols: 1 }));
  const order = items
    .map((item, index) => ({ ...item, index }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let cluster: number[] = [];
  let ends: number[] = [];
  let clusterEnd = -Infinity;
  const close = () => {
    for (const index of cluster) {
      const entry = result[index];
      if (entry) entry.cols = ends.length;
    }
    cluster = [];
    ends = [];
  };
  for (const item of order) {
    if (item.start >= clusterEnd) close();
    let col = ends.findIndex((end) => end <= item.start);
    if (col === -1) col = ends.length;
    ends[col] = item.end;
    const entry = result[item.index];
    if (entry) entry.col = col;
    cluster.push(item.index);
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  close();
  return result;
}
