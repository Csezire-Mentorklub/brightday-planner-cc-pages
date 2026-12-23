import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BellRing, CalendarDays, TriangleAlert } from "lucide-react";

import { EmptyState, LoadError, LoadingCards } from "@/components/todo/StatusScreens";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n } from "@/i18n";
import { colorClass } from "@/lib/list-style";
import { buildConflictNotices, buildNotices, isUnread } from "@/lib/notifications";
import { dayKey, startOfDay } from "@/lib/planner";
import {
  listsQuery,
  openTasksQuery,
  profileQuery,
  upcomingBlocksQuery,
  updateProfile,
} from "@/lib/todo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications — Teendők" },
      { name: "description", content: "Overdue tasks and tasks that are due soon." },
      { property: "og:title", content: "Notifications — Teendők" },
      { property: "og:description", content: "Overdue tasks and tasks that are due soon." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(listsQuery),
      context.queryClient.ensureQueryData(openTasksQuery),
      context.queryClient.ensureQueryData(profileQuery),
    ]);
  },
  component: NotificationsPage,
  pendingComponent: () => <LoadingCards count={4} />,
  errorComponent: NotificationsError,
  notFoundComponent: () => null,
});

function NotificationsError({ reset }: ErrorComponentProps) {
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

function NotificationsPage() {
  const { t, formatDeadline, formatClock, formatDay } = useI18n();
  const { data: lists } = useSuspenseQuery(listsQuery);
  const { data: openTasks } = useSuspenseQuery(openTasksQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);

  // What was unread when the page opened stays marked "New" during this visit.
  const [seenBefore] = useState(() => profile?.notifications_seen_at ?? null);
  const [now] = useState(() => new Date());
  const notices = useMemo(() => buildNotices(openTasks, now), [openTasks, now]);
  const { data: blocks } = useQuery(upcomingBlocksQuery(startOfDay(now.getTime()).toISOString()));
  const conflicts = useMemo(() => buildConflictNotices(blocks ?? [], now), [blocks, now]);

  const markSeen = useTodoMutation(updateProfile);
  const { mutate } = markSeen;
  useEffect(() => {
    mutate({ notifications_seen_at: new Date().toISOString() });
  }, [mutate]);

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        to="/lists"
        className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-3 font-bold text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <ArrowLeft className="size-5" />
        {t("lists.title")}
      </Link>
      <h1 className="mt-2 mb-5 text-3xl font-black">{t("notif.title")}</h1>

      {conflicts.length > 0 ? (
        <ul className="mb-3 space-y-3">
          {conflicts.map((notice) => {
            const { block } = notice;
            const start = Date.parse(block.start_at);
            return (
              <li key={block.id}>
                <Link
                  to="/calendar"
                  search={{ date: dayKey(start) }}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-2xl border border-l-[6px] border-destructive/60 border-l-destructive bg-card p-4 shadow-card focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                    <TriangleAlert className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-lg leading-snug font-bold break-words">
                      {block.subtasks
                        ? `${block.tasks?.title ?? ""} · ${block.subtasks.title}`
                        : (block.tasks?.title ?? "")}
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      <span className="font-semibold text-destructive">{t("notif.conflict")}</span>
                      {` · ${formatDay(start, "short")}, ${formatClock(start)}–${formatClock(Date.parse(block.end_at))}`}
                    </span>
                  </span>
                  {isUnread(notice, seenBefore) ? (
                    <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground">
                      {t("notif.new")}
                    </span>
                  ) : (
                    <span />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      {notices.length === 0 && conflicts.length > 0 ? null : notices.length === 0 ? (
        <div className="lc-violet">
          <EmptyState
            icon={<BellRing className="size-8" />}
            title={t("notif.emptyTitle")}
            text={t("notif.emptyText")}
          />
        </div>
      ) : (
        <ul className="space-y-3">
          {notices.map((notice) => {
            const { task, kind } = notice;
            const list = lists.find((l) => l.id === task.list_id);
            const overdue = kind === "overdue";
            return (
              <li key={task.id} className={colorClass(list?.color ?? "")}>
                <Link
                  to="/lists/$listId"
                  params={{ listId: task.list_id }}
                  className={cn(
                    "grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-2xl border border-l-[6px] border-border border-l-(color:--lc) bg-card p-4 shadow-card focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                    overdue && "border-destructive/60 border-l-destructive",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-10 items-center justify-center rounded-xl",
                      overdue
                        ? "bg-destructive/10 text-destructive"
                        : "bg-(--lc-soft) text-(color:--lc-ink)",
                    )}
                  >
                    {overdue ? (
                      <TriangleAlert className="size-5" />
                    ) : (
                      <CalendarDays className="size-5" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-lg leading-snug font-bold break-words">
                      {task.title}
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      <span className={cn("font-semibold", overdue && "text-destructive")}>
                        {t(overdue ? "notif.overdue" : "notif.upcoming")}
                      </span>
                      {task.deadline_date
                        ? ` · ${formatDeadline(task.deadline_date, task.deadline_time)}`
                        : null}
                      {list ? ` · ${list.name}` : null}
                    </span>
                  </span>
                  {isUnread(notice, seenBefore) ? (
                    <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground">
                      {t("notif.new")}
                    </span>
                  ) : (
                    <span />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
