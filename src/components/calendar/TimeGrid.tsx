import { useEffect, useRef } from "react";
import { CalendarDays, TriangleAlert } from "lucide-react";

import { useI18n } from "@/i18n";
import { colorClass } from "@/lib/list-style";
import {
  atTime,
  addDaysTo,
  dayKey,
  isOverloaded,
  layoutColumns,
  type DayHours,
  type Interval,
} from "@/lib/planner";
import { cn } from "@/lib/utils";

const HOUR_PX = 48;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export interface GridItem extends Interval {
  key: string;
  kind: "block" | "suggestion" | "event";
  title: string;
  /** List color name, for tasks. */
  color?: string;
  flagged?: boolean;
  done?: boolean;
  onClick?: () => void;
}

export interface GridDay {
  date: Date;
  allDay: string[];
  items: GridItem[];
  plannedMinutes: number;
  hours: DayHours | undefined;
}

function Item({ item, day, style }: { item: GridItem; day: Date; style: React.CSSProperties }) {
  const { t, formatClock } = useI18n();
  const time = `${formatClock(item.start)}–${formatClock(item.end)}`;
  const tall = (Math.min(item.end, addDaysTo(day, 1).getTime()) - item.start) / 60_000 >= 45;
  const body = (
    <>
      <span className="flex items-start gap-1">
        {item.flagged ? <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" /> : null}
        {item.kind === "event" ? <CalendarDays className="mt-0.5 size-3.5 shrink-0" /> : null}
        <span className={cn("min-w-0 break-words", !tall && "truncate", item.done && "line-through")}>
          {item.title}
        </span>
      </span>
      {tall ? <span className="block font-normal opacity-80">{time}</span> : null}
    </>
  );
  const base =
    "absolute overflow-hidden rounded-lg px-1.5 py-0.5 text-left text-xs leading-tight";

  if (item.kind === "event") {
    return (
      <div
        style={style}
        aria-label={`${t("cal.googleEvent", { title: item.title })}, ${time}`}
        className={cn(base, "border border-border bg-muted font-semibold text-muted-foreground")}
      >
        {body}
      </div>
    );
  }
  return (
    <div className={cn(colorClass(item.color ?? ""), "contents")}>
      <button
        type="button"
        style={style}
        onClick={item.onClick}
        aria-label={
          item.kind === "suggestion"
            ? t("plan.suggested", { title: item.title, time })
            : t("cal.blockNamed", { title: item.title, time })
        }
        className={cn(
          base,
          "cursor-pointer font-bold text-(color:--lc-ink) focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
          item.kind === "suggestion"
            ? "border-2 border-dashed border-(color:--lc) bg-card"
            : "border border-l-4 border-(color:--lc)/30 border-l-(color:--lc) bg-(--lc-soft)",
          item.flagged && "ring-2 ring-destructive",
          item.done && "opacity-60",
        )}
      >
        {body}
      </button>
    </div>
  );
}

export function TimeGrid({
  days,
  dailyMax,
  now,
}: {
  days: GridDay[];
  dailyMax: number;
  now: number;
}) {
  const { t, weekdayName, formatHour, formatDuration, formatDay } = useI18n();
  const scroller = useRef<HTMLDivElement>(null);
  const week = days.length > 1;

  // Start the view in the morning rather than at midnight.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR_PX - 8;
  }, []);

  const today = dayKey(now);

  return (
    <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      <div ref={scroller} className="max-h-[70dvh] overflow-auto">
        <div
          className={cn("grid", week && "min-w-[46rem]")}
          style={{ gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))` }}
        >
          <div className="sticky top-0 left-0 z-30 border-b border-border bg-card" />
          {days.map((day) => {
            const key = dayKey(day.date.getTime());
            const over = isOverloaded(day.plannedMinutes, dailyMax);
            const planned = formatDuration(day.plannedMinutes);
            const max = formatDuration(dailyMax);
            return (
              <div
                key={key}
                className="sticky top-0 z-20 min-w-0 border-b border-l border-border bg-card px-2 py-2"
              >
                <p
                  className={cn(
                    "truncate text-sm font-black",
                    key === today && "text-primary",
                  )}
                >
                  {week
                    ? `${weekdayName(day.date.getDay(), "short")} ${day.date.getDate()}`
                    : formatDay(day.date)}
                </p>
                <p
                  aria-label={t("cal.load", { planned, max })}
                  className={cn(
                    "mt-0.5 flex items-center gap-1 text-xs font-semibold text-muted-foreground",
                    over && "text-destructive",
                  )}
                >
                  {over ? <TriangleAlert className="size-3.5 shrink-0" /> : null}
                  <span className="truncate">
                    {week ? t("cal.loadShort", { planned, max }) : t("cal.load", { planned, max })}
                  </span>
                </p>
                {day.allDay.map((title, index) => (
                  <p
                    key={index}
                    aria-label={t("cal.googleEvent", { title })}
                    className="mt-1 truncate rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground"
                  >
                    {title}
                  </p>
                ))}
              </div>
            );
          })}

          <div
            className="sticky left-0 z-10 border-r border-border bg-card"
            style={{ height: 24 * HOUR_PX }}
          >
            {HOURS.map((hour) =>
              hour === 0 ? null : (
                <span
                  key={hour}
                  className="absolute right-1.5 -translate-y-1/2 text-xs text-muted-foreground"
                  style={{ top: hour * HOUR_PX }}
                >
                  {formatHour(hour)}
                </span>
              ),
            )}
          </div>
          {days.map((day) => {
            const dayStart = day.date.getTime();
            const dayEnd = addDaysTo(day.date, 1).getTime();
            const y = (ms: number) =>
              ((Math.min(Math.max(ms, dayStart), dayEnd) - dayStart) / 3_600_000) * HOUR_PX;
            const open = day.hours?.on
              ? { start: atTime(day.date, day.hours.start), end: atTime(day.date, day.hours.end) }
              : null;
            const layout = layoutColumns(day.items);
            return (
              <div
                key={dayStart}
                className="relative border-l border-border"
                style={{ height: 24 * HOUR_PX }}
              >
                {open ? (
                  <>
                    <div className="absolute inset-x-0 top-0 bg-muted/70" style={{ height: y(open.start) }} />
                    <div className="absolute inset-x-0 bottom-0 bg-muted/70" style={{ top: y(open.end) }} />
                  </>
                ) : (
                  <div className="absolute inset-0 bg-muted/70" />
                )}
                {HOURS.map((hour) =>
                  hour === 0 ? null : (
                    <div
                      key={hour}
                      className="absolute inset-x-0 border-t border-border/70"
                      style={{ top: hour * HOUR_PX }}
                    />
                  ),
                )}
                {day.items.map((item, index) => {
                  const slot = layout[index] ?? { col: 0, cols: 1 };
                  const top = y(item.start);
                  return (
                    <Item
                      key={item.key}
                      item={item}
                      day={day.date}
                      style={{
                        top,
                        height: Math.max(y(item.end) - top - 1, 20),
                        left: `calc(${(slot.col / slot.cols) * 100}% + 2px)`,
                        width: `calc(${100 / slot.cols}% - 4px)`,
                      }}
                    />
                  );
                })}
                {now >= dayStart && now < dayEnd ? (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-destructive"
                    style={{ top: y(now) }}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
