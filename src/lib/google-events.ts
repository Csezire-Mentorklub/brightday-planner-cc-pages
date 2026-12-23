// Pure rules for Google Calendar events: which ones count as busy time, which planned
// blocks they overlap, and how rate-limited requests are retried. Event data only ever
// lives in memory; nothing here stores it.
import { overlaps, type Interval } from "./planner";

/** The fields read from a Google Calendar event. */
export interface RawGoogleEvent {
  id?: string;
  summary?: string;
  status?: string;
  transparency?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
}

export interface GoogleEvent {
  id: string;
  title: string;
  /** ISO date-time, or "YYYY-MM-DD" for all-day events (end is exclusive). */
  start: string;
  end: string;
  allDay: boolean;
}

/** Events that take up time: not cancelled, not marked "free", not declined by the user. */
export function busyEvents(items: ReadonlyArray<RawGoogleEvent>): GoogleEvent[] {
  const events: GoogleEvent[] = [];
  for (const item of items) {
    if (!item.id || item.status === "cancelled") continue;
    if (item.transparency === "transparent") continue;
    if (item.attendees?.some((a) => a.self === true && a.responseStatus === "declined")) continue;
    const allDay = typeof item.start?.date === "string";
    const start = item.start?.date ?? item.start?.dateTime;
    const end = item.end?.date ?? item.end?.dateTime;
    if (!start || !end) continue;
    events.push({ id: item.id, title: item.summary ?? "", start, end, allDay });
  }
  return events;
}

function zoneOffsetMs(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return wall - Math.floor(ms / 1000) * 1000;
}

/** The moment a calendar day ("YYYY-MM-DD") starts in a time zone. */
export function zonedDayStart(date: string, timeZone: string): number {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const first = utc - zoneOffsetMs(utc, timeZone);
  return utc - zoneOffsetMs(first, timeZone);
}

/** When an event is busy, as moments; all-day events run from midnight to midnight. */
export function eventInterval(
  event: Pick<GoogleEvent, "start" | "end" | "allDay">,
  dayStart: (date: string) => number,
): Interval | null {
  const start = event.allDay ? dayStart(event.start) : Date.parse(event.start);
  const end = event.allDay ? dayStart(event.end) : Date.parse(event.end);
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end } : null;
}

/** The planned blocks that at least one event overlaps. */
export function conflictingBlockIds(
  blocks: ReadonlyArray<Interval & { id: string }>,
  events: ReadonlyArray<Interval>,
): Set<string> {
  const ids = new Set<string>();
  for (const block of blocks) {
    if (events.some((event) => overlaps(event, block))) ids.add(block.id);
  }
  return ids;
}

const RATE_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"]);

/** The short machine reason of a failed request; never any calendar content. */
export function errorReason(body: unknown): string {
  if (!body || typeof body !== "object") return "unknown";
  const record = body as Record<string, unknown>;
  const error = record["error"];
  if (error && typeof error === "object") {
    const inner = error as Record<string, unknown>;
    const first: unknown = Array.isArray(inner["errors"]) ? inner["errors"][0] : null;
    if (first && typeof first === "object") {
      const reason = (first as Record<string, unknown>)["reason"];
      if (typeof reason === "string") return reason;
    }
    if (typeof inner["status"] === "string") return inner["status"];
  }
  return typeof record["type"] === "string" ? record["type"] : "unknown";
}

/** Google asks to slow down with 429, or with 403 and a rate-limit reason. */
export function isRateLimited(status: number, body: unknown): boolean {
  if (status === 429) return true;
  return status === 403 && RATE_REASONS.has(errorReason(body));
}

/** Tries again with growing pauses while the result asks for it: at most 3 retries. */
export async function withBackoff<T>(
  attempt: () => Promise<T>,
  shouldRetry: (value: T) => boolean | Promise<boolean>,
  options: { retries?: number; baseMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const retries = options.retries ?? 3;
  const baseMs = options.baseMs ?? 500;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let value = await attempt();
  for (let i = 0; i < retries && (await shouldRetry(value)); i++) {
    await sleep(baseMs * 2 ** i);
    value = await attempt();
  }
  return value;
}
