import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { ChevronLeft, ChevronRight, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { PlanPanel, type PlanItem, type UnfitItem } from "@/components/calendar/PlanPanel";
import { SlotDialog, type SlotTarget } from "@/components/calendar/SlotDialog";
import { TimeGrid, type GridDay, type GridItem } from "@/components/calendar/TimeGrid";
import { LoadError, LoadingCards } from "@/components/todo/StatusScreens";
import { Button } from "@/components/ui/button";
import { useGoogleEvents } from "@/hooks/use-google-calendar";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n } from "@/i18n";
import {
  addDaysTo,
  dayKey,
  findConflicts,
  isOverloaded,
  MAX_PLAN_DAYS,
  overlaps,
  parseAvailability,
  plannedMinutesByDay,
  startOfDay,
  suggestPlan,
  type Interval,
  type Plan,
  type Suggestion,
} from "@/lib/planner";
import { deadlineMs } from "@/lib/ranking";
import {
  blocksQuery,
  createBlocks,
  deleteBlock,
  listsQuery,
  moveBlock,
  planTasksQuery,
  profileQuery,
  upcomingBlocksQuery,
  type BlockRow,
} from "@/lib/todo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: () => ({
    meta: [
      { title: "Calendar — Teendők" },
      { name: "description", content: "Plan time for your tasks next to your calendar events." },
      { property: "og:title", content: "Calendar — Teendők" },
      { property: "og:description", content: "Plan time for your tasks next to your calendar events." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: z.object({ view: z.string().optional(), date: z.string().optional() }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(listsQuery),
      context.queryClient.ensureQueryData(profileQuery),
      context.queryClient.ensureQueryData(planTasksQuery),
    ]),
  component: CalendarPage,
  pendingComponent: () => <LoadingCards count={3} />,
  errorComponent: CalendarError,
  notFoundComponent: () => null,
});

function CalendarError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <LoadError
      onRetry={() => {
        void router.invalidate();
        reset();
      }}
    />
  );
}

type View = "day" | "week";

interface CalBlock extends Interval {
  id: string;
  task_id: string;
  subtask_id: string | null;
  row: BlockRow;
}

interface CalEvent extends Interval {
  id: string;
  title: string;
}

function toBlocks(rows: ReadonlyArray<BlockRow> | undefined): CalBlock[] {
  return (rows ?? []).map((row) => ({
    id: row.id,
    task_id: row.task_id,
    subtask_id: row.subtask_id,
    start: Date.parse(row.start_at),
    end: Date.parse(row.end_at),
    row,
  }));
}

function blockTitle(row: BlockRow): string {
  const task = row.tasks?.title ?? "";
  return row.subtasks ? `${task} · ${row.subtasks.title}` : task;
}

function blockDeadline(row: BlockRow): number | null {
  const own = row.subtasks ? deadlineMs(row.subtasks) : null;
  const parent = row.tasks ? deadlineMs(row.tasks) : null;
  if (own === null) return parent;
  return parent === null ? own : Math.min(own, parent);
}

function CalendarPage() {
  const { t, formatClock, formatDay, formatDuration, formatDeadline } = useI18n();
  const { data: lists } = useSuspenseQuery(listsQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);
  const { data: planTasks } = useSuspenseQuery(planTasksQuery);

  // Day view on phones, week view on wider screens; this page only renders in the browser.
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const view: View = search.view === "day" || search.view === "week"
    ? search.view
    : window.matchMedia("(min-width: 768px)").matches ? "week" : "day";
  const anchor = useMemo(() => {
    if (search.date && /^\d{4}-\d{2}-\d{2}$/.test(search.date)) {
      const date = new Date(`${search.date}T00:00:00`);
      if (Number.isFinite(date.getTime())) return date;
    }
    return startOfDay(Date.now());
  }, [search.date]);
  const setView = (view: View) => void navigate({ search: (prev) => ({ ...prev, view }) });
  const changeDate = (date: Date) => void navigate({ search: (prev) => ({ ...prev, date: dayKey(date.getTime()) }) });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const days = useMemo(() => {
    if (view === "day") return [anchor];
    const monday = addDaysTo(anchor, -((anchor.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => addDaysTo(monday, i));
  }, [view, anchor]);
  const first = days[0] ?? anchor;
  const fromIso = first.toISOString();
  const toIso = addDaysTo(first, days.length).toISOString();

  const todayKey = dayKey(now);
  const ahead = useMemo(() => {
    const [y = 1970, m = 1, d = 1] = todayKey.split("-").map(Number);
    const today = new Date(y, m - 1, d);
    return {
      from: today.toISOString(),
      to: addDaysTo(today, MAX_PLAN_DAYS + 1).toISOString(),
    };
  }, [todayKey]);

  const visibleBlocks = useQuery({
    ...blocksQuery(fromIso, toIso),
    placeholderData: (previous) => previous,
  });
  const upcomingBlocks = useQuery(upcomingBlocksQuery(ahead.from));
  const visibleGoogle = useGoogleEvents(fromIso, toIso);
  const aheadGoogle = useGoogleEvents(ahead.from, ahead.to);

  const availability = useMemo(
    () => parseAvailability(profile?.availability),
    [profile?.availability],
  );
  const dailyMax = profile?.daily_max_minutes ?? 240;

  const colorOf = (listId: string | undefined) =>
    lists.find((l) => l.id === listId)?.color ?? "";

  const [plan, setPlan] = useState<Plan | null>(null);
  const [moving, setMoving] = useState<Suggestion | null>(null);
  const [editing, setEditing] = useState<CalBlock | null>(null);

  const accept = useTodoMutation(createBlocks);
  const move = useTodoMutation(moveBlock, () => setEditing(null));
  const remove = useTodoMutation(deleteBlock, () => setEditing(null));

  const aheadEvents = useMemo<CalEvent[]>(
    () =>
      (aheadGoogle.data?.events ?? [])
        .map((e) => ({
          id: e.id,
          title: e.title || t("cal.busy"),
          start: Date.parse(e.allDay ? `${e.start}T00:00:00` : e.start),
          end: Date.parse(e.allDay ? `${e.end}T00:00:00` : e.end),
        })),
    [aheadGoogle.data, t],
  );

  const openUpcoming = useMemo(
    () => toBlocks(upcomingBlocks.data).filter((b) => b.row.tasks?.completed === false),
    [upcomingBlocks.data],
  );

  const conflicts = useMemo(
    () =>
      findConflicts({
        blocks: openUpcoming,
        events: aheadEvents,
        availability,
        dailyMaxMinutes: dailyMax,
        now: new Date(now),
        deadlineOf: (block) => blockDeadline(block.row),
      }),
    [openUpcoming, aheadEvents, availability, dailyMax, now],
  );
  const flagged = new Set(conflicts.map((c) => c.block.id));

  function slotText(slot: Interval): string {
    return `${formatDay(slot.start, "short")}, ${formatClock(slot.start)}–${formatClock(slot.end)}`;
  }

  function suggestionTitle(s: Suggestion): string {
    const task = planTasks.find((x) => x.id === s.taskId);
    const sub = task?.subtasks.find((x) => x.id === s.subtaskId);
    return sub ? `${task?.title ?? ""} · ${sub.title}` : (task?.title ?? "");
  }

  function suggestionDeadline(s: Suggestion): { ms: number; text: string } | null {
    const task = planTasks.find((x) => x.id === s.taskId);
    const sub = task?.subtasks.find((x) => x.id === s.subtaskId);
    const candidates = [sub, task].flatMap((d) => {
      const ms = d ? deadlineMs(d) : null;
      return d && ms !== null && d.deadline_date
        ? [{ ms, text: formatDeadline(d.deadline_date, d.deadline_time) }]
        : [];
    });
    candidates.sort((a, b) => a.ms - b.ms);
    return candidates[0] ?? null;
  }

  function makePlan() {
    setPlan(
      suggestPlan({
        tasks: planTasks,
        blocks: openUpcoming,
        events: aheadEvents,
        availability,
        dailyMaxMinutes: dailyMax,
        now: new Date(),
      }),
    );
  }

  function toRow(s: Suggestion) {
    return {
      task_id: s.taskId,
      subtask_id: s.subtaskId,
      start_at: new Date(s.start).toISOString(),
      end_at: new Date(s.end).toISOString(),
    };
  }

  function drop(keys: ReadonlyArray<string>) {
    setPlan((current) => {
      if (!current) return current;
      const suggestions = current.suggestions.filter((s) => !keys.includes(s.key));
      return suggestions.length === 0 && current.unfit.length === 0
        ? null
        : { ...current, suggestions };
    });
  }

  function acceptSome(suggestions: ReadonlyArray<Suggestion>) {
    accept.mutate(suggestions.map(toRow), {
      onSuccess: () => {
        drop(suggestions.map((s) => s.key));
        toast.success(t("plan.accepted"));
      },
    });
  }

  const planItems: PlanItem[] = (plan?.suggestions ?? []).map((suggestion) => {
    const task = planTasks.find((x) => x.id === suggestion.taskId);
    return {
      suggestion,
      title: suggestionTitle(suggestion),
      color: colorOf(task?.list_id),
      lateDeadline: suggestion.late ? (suggestionDeadline(suggestion)?.text ?? null) : null,
    };
  });
  const unfitItems: UnfitItem[] = (plan?.unfit ?? []).map((u) => ({
    key: `${u.taskId}:${u.subtaskId ?? ""}`,
    title: suggestionTitle({ ...u, key: "", start: 0, end: 0, late: false, part: 1, parts: 1 }),
    minutes: u.minutes,
  }));

  const blocks = toBlocks(visibleBlocks.data);
  const load = plannedMinutesByDay(blocks);
  const googleEvents = visibleGoogle.data?.events ?? [];

  const gridDays: GridDay[] = days.map((date) => {
    const key = dayKey(date.getTime());
    const span = { start: date.getTime(), end: addDaysTo(date, 1).getTime() };
    const items: GridItem[] = [];
    for (const event of googleEvents) {
      if (event.allDay) continue;
      const slot = { start: Date.parse(event.start), end: Date.parse(event.end) };
      if (overlaps(slot, span)) {
        items.push({
          ...slot,
          key: `e-${event.id}`,
          kind: "event",
          title: event.title || t("cal.busy"),
        });
      }
    }
    for (const block of blocks) {
      if (!overlaps(block, span)) continue;
      items.push({
        start: block.start,
        end: block.end,
        key: `b-${block.id}`,
        kind: "block",
        title: blockTitle(block.row),
        color: colorOf(block.row.tasks?.list_id),
        flagged: flagged.has(block.id),
        done: block.row.tasks?.completed === true,
        onClick: () => setEditing(block),
      });
    }
    for (const item of planItems) {
      if (!overlaps(item.suggestion, span)) continue;
      items.push({
        start: item.suggestion.start,
        end: item.suggestion.end,
        key: `s-${item.suggestion.key}`,
        kind: "suggestion",
        title: item.title,
        color: item.color,
        onClick: () => setMoving(item.suggestion),
      });
    }
    return {
      date,
      items,
      allDay: googleEvents
        .filter((e) => e.allDay && e.start <= key && key < e.end)
        .map((e) => e.title || t("cal.busy")),
      plannedMinutes: load.get(key) ?? 0,
      hours: availability[date.getDay()],
    };
  });

  const overloaded = gridDays.filter((d) => isOverloaded(d.plannedMinutes, dailyMax));
  const googleState = visibleGoogle.data?.state;
  const step = view === "day" ? 1 : 7;

  const movingTarget: SlotTarget | null = moving
    ? { ...moving, heading: t("plan.moveTitle"), title: suggestionTitle(moving) }
    : null;
  const editingTarget: SlotTarget | null = editing
    ? { ...editing, heading: t("cal.blockTitle"), title: blockTitle(editing.row) }
    : null;

  return (
    <div>
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h1 className="text-3xl font-black">{t("cal.title")}</h1>
        <div
          role="group"
          aria-label={t("cal.view")}
          className="grid grid-cols-2 rounded-full border border-border bg-card p-1"
        >
          {(["day", "week"] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={cn(
                "h-10 cursor-pointer rounded-full px-4 font-bold text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                view === id && "bg-primary text-primary-foreground",
              )}
            >
              {t(id === "day" ? "cal.day" : "cal.week")}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 grid grid-cols-[auto_auto_auto_minmax(0,1fr)] items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label={t("cal.prev")}
          onClick={() => changeDate(addDaysTo(anchor, -step))}
          className="size-11 rounded-full bg-card"
        >
          <ChevronLeft className="size-5" />
        </Button>
        <Button
          variant="outline"
          onClick={() => changeDate(startOfDay(Date.now()))}
          className="h-11 rounded-full bg-card px-4 text-base"
        >
          {t("cal.today")}
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("cal.next")}
          onClick={() => changeDate(addDaysTo(anchor, step))}
          className="size-11 rounded-full bg-card"
        >
          <ChevronRight className="size-5" />
        </Button>
        <Button disabled={upcomingBlocks.isPending || upcomingBlocks.isError || aheadGoogle.isPending || aheadGoogle.isError || aheadGoogle.data?.state === "error" || aheadGoogle.data?.state === "reconnect"} onClick={makePlan} className="h-11 justify-self-end rounded-full px-4 text-base">
          <Sparkles />
          {t("plan.suggest")}
        </Button>
      </div>

      {conflicts.length > 0 ? (
        <section
          role="alert"
          className="mb-4 rounded-3xl border border-destructive/50 bg-destructive/10 p-4"
        >
          <h2 className="flex items-center gap-2 text-lg font-black text-destructive">
            <TriangleAlert className="size-5 shrink-0" />
            {t("conflict.title")}
          </h2>
          <ul className="mt-2 space-y-3">
            {conflicts.map(({ block, event, suggestion }) => (
              <li key={block.id}>
                <p className="font-semibold break-words">
                  {t("conflict.text", {
                    task: blockTitle(block.row),
                    time: slotText(block),
                    event: event.title,
                  })}
                  {suggestion ? null : ` ${t("conflict.none")}`}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {suggestion ? (
                    <Button
                      disabled={move.isPending}
                      onClick={() =>
                        move.mutate({
                          id: block.id,
                          start_at: new Date(suggestion.start).toISOString(),
                          end_at: new Date(suggestion.end).toISOString(),
                        })
                      }
                      className="h-11 rounded-full px-4"
                    >
                      {t("conflict.move", { time: slotText(suggestion) })}
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    onClick={() => setEditing(block)}
                    className="h-11 rounded-full bg-card px-4"
                  >
                    {t("conflict.change")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {plan ? (
        <PlanPanel
          items={planItems}
          unfit={unfitItems}
          busy={accept.isPending}
          onAccept={(s) => acceptSome([s])}
          onMove={setMoving}
          onReject={(s) => drop([s.key])}
          onAcceptAll={() => acceptSome(plan.suggestions)}
          onDiscard={() => setPlan(null)}
        />
      ) : null}

      {overloaded.length > 0 ? (
        <ul
          role="alert"
          className="mb-4 space-y-1 rounded-2xl bg-destructive/10 p-3 text-sm font-bold text-destructive"
        >
          {overloaded.map((day) => (
            <li key={day.date.getTime()} className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {t("cal.overloaded", {
                day: formatDay(day.date),
                extra: formatDuration(day.plannedMinutes - dailyMax),
              })}
            </li>
          ))}
        </ul>
      ) : null}

      {visibleBlocks.isError ? (
        <p role="alert" className="mb-4 font-semibold text-destructive">
          {t("common.loadErrorText")}
        </p>
      ) : null}

      <TimeGrid key={view} days={gridDays} dailyMax={dailyMax} now={now} />

      {googleState === "disconnected" || googleState === "reconnect" ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {t(googleState === "reconnect" ? "cal.googleReconnect" : "cal.connectHint")}{" "}
          <Link to="/settings" className="font-bold text-primary underline">
            {t("cal.openSettings")}
          </Link>
        </p>
      ) : null}
      {googleState === "error" || visibleGoogle.isError ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-destructive">
          {t("cal.googleError")}
        </p>
      ) : null}

      <SlotDialog
        target={movingTarget}
        onClose={() => setMoving(null)}
        onSave={(slot) => {
          if (!moving) return;
          const deadline = suggestionDeadline(moving);
          setPlan((current) =>
            current
              ? {
                  ...current,
                  suggestions: current.suggestions
                    .map((s) =>
                      s.key === moving.key
                        ? { ...s, ...slot, late: deadline !== null && slot.end > deadline.ms }
                        : s,
                    )
                    .sort((a, b) => a.start - b.start),
                }
              : current,
          );
          setMoving(null);
        }}
      />
      <SlotDialog
        target={editingTarget}
        busy={move.isPending || remove.isPending}
        onClose={() => setEditing(null)}
        onSave={(slot) => {
          if (!editing) return;
          move.mutate({
            id: editing.id,
            start_at: new Date(slot.start).toISOString(),
            end_at: new Date(slot.end).toISOString(),
          });
        }}
        onRemove={() => {
          if (editing) remove.mutate(editing.id);
        }}
      />
    </div>
  );
}
