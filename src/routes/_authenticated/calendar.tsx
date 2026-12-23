import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { ChevronLeft, ChevronRight, RefreshCw, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { ConflictDialog, type ConflictView } from "@/components/calendar/ConflictDialog";
import { PlanPanel, type PlanItem, type UnfitItem } from "@/components/calendar/PlanPanel";
import { SlotDialog, type SlotTarget } from "@/components/calendar/SlotDialog";
import { TimeGrid, type GridDay, type GridItem } from "@/components/calendar/TimeGrid";
import { LoadError, LoadingCards } from "@/components/todo/StatusScreens";
import { Button } from "@/components/ui/button";
import {
  useFreshGoogleEvents,
  useGoogleConnect,
  useGoogleEvents,
} from "@/hooks/use-google-calendar";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n } from "@/i18n";
import { eventInterval, type GoogleEvent } from "@/lib/google-events";
import {
  addDaysTo,
  dayKey,
  findFreeSlot,
  isOverloaded,
  MAX_PLAN_DAYS,
  minutesOf,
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

/** A block or a suggestion about to be saved at a time, checked for overlaps first. */
interface Candidate extends Interval {
  key: string;
  title: string;
  deadline: number | null;
  block: CalBlock | null;
  suggestion: Suggestion | null;
}

interface Clash {
  candidate: Candidate;
  /** Names of the planned tasks and calendar events in the way. */
  overlapping: string[];
  /** True when a Google Calendar event is among them. */
  google: boolean;
  freeSlot: Interval | null;
  /** The block already sits at this time: the overlap came later. */
  existing: boolean;
}

function localDayStart(date: string): number {
  return Date.parse(`${date}T00:00:00`);
}

/** Events as busy times on this device's clock. Kept in memory only. */
function toEvents(events: ReadonlyArray<GoogleEvent>, untitled: string): CalEvent[] {
  return events.flatMap((event) => {
    const slot = eventInterval(event, localDayStart);
    return slot ? [{ ...slot, id: event.id, title: event.title || untitled }] : [];
  });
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
  const freshEvents = useFreshGoogleEvents();
  const queryClient = useQueryClient();
  const { connect, pending: connecting } = useGoogleConnect();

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
  const [clash, setClash] = useState<Clash | null>(null);
  const [checking, setChecking] = useState(false);

  const accept = useTodoMutation(createBlocks);
  const move = useTodoMutation(moveBlock, () => {
    setEditing(null);
    setClash(null);
  });
  const remove = useTodoMutation(deleteBlock, () => setEditing(null));

  const openUpcoming = useMemo(
    () => toBlocks(upcomingBlocks.data).filter((b) => b.row.tasks?.completed === false),
    [upcomingBlocks.data],
  );

  // Blocks flagged in our own data: by a Google push notification or by any fetch.
  const flaggedBlocks = openUpcoming.filter(
    (b) => b.row.google_conflict_at !== null && b.end > now,
  );
  const flagged = new Set(flaggedBlocks.map((b) => b.id));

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

  async function makePlan() {
    setChecking(true);
    try {
      // "Suggest a plan" always works from freshly fetched events.
      const google = await freshEvents(ahead.from, ahead.to).catch(() => null);
      if (google?.state === "busy") toast.warning(t("cal.googleBusy"));
      else if (!google || google.state === "error" || google.state === "reconnect") {
        toast.warning(t("plan.noGoogle"));
      }
      setPlan(
        suggestPlan({
          tasks: planTasks,
          blocks: openUpcoming,
          events: google?.state === "connected" ? toEvents(google.events, t("cal.busy")) : [],
          availability,
          dailyMaxMinutes: dailyMax,
          now: new Date(),
        }),
      );
    } finally {
      setChecking(false);
    }
  }

  /**
   * Before saving: checks the new times against the other planned blocks and against
   * Google events fetched right now. A Google problem never stops the save; it only
   * means the check is incomplete.
   */
  async function checkSlots(candidates: ReadonlyArray<Candidate>) {
    const nowMs = Date.now();
    const today = startOfDay(nowMs);
    const firstDay = startOfDay(Math.min(...candidates.map((c) => c.start)));
    const lastDay = addDaysTo(startOfDay(Math.max(...candidates.map((c) => c.end))), 1);
    // One request covers the new time and the days a free slot may be offered in.
    let from = new Date(Math.min(today.getTime(), firstDay.getTime()));
    let to = new Date(Math.max(addDaysTo(today, MAX_PLAN_DAYS + 1).getTime(), lastDay.getTime()));
    const wide = to.getTime() - from.getTime() <= 60 * 86_400_000;
    if (!wide) {
      from = firstDay;
      to = lastDay;
    }
    const [rows, google] = await Promise.all([
      queryClient.fetchQuery({
        ...blocksQuery(from.toISOString(), to.toISOString()),
        staleTime: 0,
      }),
      freshEvents(from.toISOString(), to.toISOString()).catch(() => null),
    ]);
    const others = toBlocks(rows).filter((b) => b.row.tasks?.completed === false);
    const events = google?.state === "connected" ? toEvents(google.events, t("cal.busy")) : [];
    const failed: "busy" | "failed" | null =
      google?.state === "busy"
        ? "busy"
        : !google || google.state === "error" || google.state === "reconnect"
          ? "failed"
          : null;

    const clashes = new Map<string, Clash>();
    for (const candidate of candidates) {
      const rest = others.filter((b) => b.id !== candidate.block?.id);
      const blockHits = rest.filter((b) => overlaps(b, candidate));
      const eventHits = events.filter((e) => overlaps(e, candidate));
      if (blockHits.length + eventHits.length === 0) continue;
      const freeFrom = (from: number) =>
        findFreeSlot({
          minutes: minutesOf(candidate),
          deadline: candidate.deadline,
          blocks: [...rest, ...candidates.filter((c) => c.key !== candidate.key)],
          events,
          availability,
          dailyMaxMinutes: dailyMax,
          now: new Date(from),
        });
      clashes.set(candidate.key, {
        candidate,
        overlapping: [
          ...blockHits.map((b) => blockTitle(b.row)),
          ...eventHits.map((e) => t("clash.googleEvent", { title: e.title })),
        ],
        google: eventHits.length > 0,
        // The nearest free time after the one asked for; any earlier one only as a fallback.
        freeSlot: wide
          ? (freeFrom(Math.max(nowMs, candidate.start)) ?? freeFrom(nowMs))
          : null,
        existing: false,
      });
    }
    return { clashes, failed };
  }

  async function runCheck(candidates: ReadonlyArray<Candidate>) {
    setChecking(true);
    try {
      const result = await checkSlots(candidates);
      if (result.failed) toast.warning(t(result.failed === "busy" ? "check.busy" : "check.failed"));
      return result;
    } catch (error) {
      console.error(error);
      toast.error(t("common.errorGeneric"));
      return null;
    } finally {
      setChecking(false);
    }
  }

  function candidateOfBlock(block: CalBlock, slot: Interval): Candidate {
    return {
      ...slot,
      key: `b-${block.id}`,
      title: blockTitle(block.row),
      deadline: blockDeadline(block.row),
      block,
      suggestion: null,
    };
  }

  function candidateOfSuggestion(suggestion: Suggestion): Candidate {
    return {
      start: suggestion.start,
      end: suggestion.end,
      key: `s-${suggestion.key}`,
      title: suggestionTitle(suggestion),
      deadline: suggestionDeadline(suggestion)?.ms ?? null,
      block: null,
      suggestion,
    };
  }

  /** Saves a block or an accepted suggestion at a time, with or without the conflict flag. */
  function saveCandidate(candidate: Candidate, slot: Interval, overlapsGoogle: boolean) {
    const times = {
      start_at: new Date(slot.start).toISOString(),
      end_at: new Date(slot.end).toISOString(),
      google_conflict_at: overlapsGoogle ? new Date().toISOString() : null,
    };
    if (candidate.block) {
      move.mutate({ id: candidate.block.id, ...times });
    } else if (candidate.suggestion) {
      const { suggestion } = candidate;
      accept.mutate([{ task_id: suggestion.taskId, subtask_id: suggestion.subtaskId, ...times }], {
        onSuccess: () => {
          drop([suggestion.key]);
          setClash(null);
          toast.success(t("plan.accepted"));
        },
      });
    }
  }

  /** A moved (or resized) block: checked first, saved straight away when the time is free. */
  async function saveBlockSlot(block: CalBlock, slot: Interval) {
    const candidate = candidateOfBlock(block, slot);
    const result = await runCheck([candidate]);
    if (!result) return;
    const found = result.clashes.get(candidate.key);
    if (found) {
      setEditing(null);
      setClash(found);
    } else {
      saveCandidate(candidate, slot, false);
    }
  }

  /** A flagged block: looks again right now and offers a free slot. */
  async function resolveFlag(block: CalBlock) {
    const candidate = candidateOfBlock(block, block);
    const result = await runCheck([candidate]);
    if (!result) return;
    const found = result.clashes.get(candidate.key);
    if (found) setClash({ ...found, existing: true });
    else if (!result.failed) toast.success(t("conflict.gone"));
    void queryClient.invalidateQueries({ queryKey: ["todo", "blocks"] });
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

  /** Accepted suggestions: the free ones are saved, the first taken one is asked about. */
  async function acceptSome(suggestions: ReadonlyArray<Suggestion>) {
    if (suggestions.length === 0) return;
    const candidates = suggestions.map(candidateOfSuggestion);
    const result = await runCheck(candidates);
    if (!result) return;
    const free = candidates.filter((c) => !result.clashes.has(c.key));
    if (free.length > 0) {
      accept.mutate(
        free.map((c) => ({
          task_id: c.suggestion?.taskId ?? "",
          subtask_id: c.suggestion?.subtaskId ?? null,
          start_at: new Date(c.start).toISOString(),
          end_at: new Date(c.end).toISOString(),
          google_conflict_at: null,
        })),
        {
          onSuccess: () => {
            drop(free.flatMap((c) => (c.suggestion ? [c.suggestion.key] : [])));
            toast.success(t("plan.accepted"));
          },
        },
      );
    }
    const taken = candidates.find((c) => result.clashes.has(c.key));
    setClash(taken ? (result.clashes.get(taken.key) ?? null) : null);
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
  const clashView: ConflictView | null = clash
    ? {
        title: clash.candidate.title,
        time: slotText(clash.candidate),
        overlapping: clash.overlapping,
        suggestion: clash.freeSlot ? slotText(clash.freeSlot) : null,
        existing: clash.existing,
      }
    : null;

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

      <div className="mb-4 flex flex-wrap items-center gap-2">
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
        {googleState && googleState !== "disconnected" ? (
          <Button
            variant="outline"
            size="icon"
            aria-label={t("cal.refresh")}
            disabled={visibleGoogle.isFetching}
            onClick={() => void visibleGoogle.refetch()}
            className="size-11 rounded-full bg-card"
          >
            <RefreshCw className={cn("size-5", visibleGoogle.isFetching && "animate-spin")} />
          </Button>
        ) : null}
        <Button
          disabled={upcomingBlocks.isPending || upcomingBlocks.isError || checking}
          onClick={() => void makePlan()}
          className="ml-auto h-11 rounded-full px-4 text-base"
        >
          <Sparkles />
          {t("plan.suggest")}
        </Button>
      </div>

      {flaggedBlocks.length > 0 ? (
        <section
          role="alert"
          className="mb-4 rounded-3xl border border-destructive/50 bg-destructive/10 p-4"
        >
          <h2 className="flex items-center gap-2 text-lg font-black text-destructive">
            <TriangleAlert className="size-5 shrink-0" />
            {t("conflict.title")}
          </h2>
          <ul className="mt-2 space-y-3">
            {flaggedBlocks.map((block) => (
              <li key={block.id}>
                <p className="font-semibold break-words">
                  {t("conflict.flagged", { task: blockTitle(block.row), time: slotText(block) })}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    disabled={checking || move.isPending}
                    onClick={() => void resolveFlag(block)}
                    className="h-11 rounded-full px-4"
                  >
                    {t("conflict.find")}
                  </Button>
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
          busy={accept.isPending || checking}
          onAccept={(s) => void acceptSome([s])}
          onMove={setMoving}
          onReject={(s) => drop([s.key])}
          onAcceptAll={() => void acceptSome(plan.suggestions)}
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

      {googleState === "disconnected" ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {t("cal.connectHint")}{" "}
          <Link to="/settings" className="font-bold text-primary underline">
            {t("cal.openSettings")}
          </Link>
        </p>
      ) : null}
      {googleState === "reconnect" ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold text-destructive">{t("cal.googleReconnect")}</p>
          <Button
            variant="outline"
            disabled={connecting}
            onClick={() => void connect(true)}
            className="h-11 rounded-full bg-card px-4"
          >
            {t("settings.googleReconnect")}
          </Button>
        </div>
      ) : null}
      {googleState === "busy" ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-destructive">
          {t("cal.googleBusy")}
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
        busy={move.isPending || remove.isPending || checking}
        onClose={() => setEditing(null)}
        onSave={(slot) => {
          if (editing) void saveBlockSlot(editing, slot);
        }}
        onRemove={() => {
          if (editing) remove.mutate(editing.id);
        }}
      />
      <ConflictDialog
        conflict={clashView}
        busy={move.isPending || accept.isPending}
        onClose={() => setClash(null)}
        onUseSuggestion={() => {
          if (clash?.freeSlot) saveCandidate(clash.candidate, clash.freeSlot, false);
        }}
        onChooseOther={() => {
          if (!clash) return;
          const { block, suggestion } = clash.candidate;
          setClash(null);
          if (block) setEditing(block);
          else if (suggestion) setMoving(suggestion);
        }}
        onSaveAnyway={() => {
          if (!clash) return;
          if (clash.existing) setClash(null);
          else saveCandidate(clash.candidate, clash.candidate, clash.google);
        }}
      />
    </div>
  );
}
