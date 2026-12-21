import {
  createFileRoute,
  Link,
  notFound,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, PartyPopper, Pencil, SearchX, Sparkles } from "lucide-react";

import { Fab } from "@/components/todo/Fab";
import { ListDialog } from "@/components/todo/ListDialog";
import { EmptyState, LoadError, LoadingCards } from "@/components/todo/StatusScreens";
import { TaskCard } from "@/components/todo/TaskCard";
import { TaskDialog } from "@/components/todo/TaskDialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useI18n } from "@/i18n";
import { colorClass, iconFor } from "@/lib/list-style";
import { rankTasks } from "@/lib/ranking";
import { listsQuery, listTasksQuery } from "@/lib/todo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/lists/$listId")({
  head: () => ({
    meta: [
      { title: "List — Teendők" },
      { name: "description", content: "Tasks in this list, sorted by importance and deadline." },
      { property: "og:title", content: "List — Teendők" },
      { property: "og:description", content: "Tasks in this list, sorted by importance and deadline." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.listId)) throw notFound();
    const [lists] = await Promise.all([
      context.queryClient.ensureQueryData(listsQuery),
      context.queryClient.ensureQueryData(listTasksQuery(params.listId)),
    ]);
    if (!lists.some((l) => l.id === params.listId)) throw notFound();
  },
  component: ListPage,
  pendingComponent: () => <LoadingCards count={5} />,
  errorComponent: ListError,
  notFoundComponent: ListNotFound,
});

function ListError({ reset }: ErrorComponentProps) {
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

function ListNotFound() {
  const { t } = useI18n();
  return (
    <div className="pt-10">
      <EmptyState
        icon={<SearchX className="size-8" />}
        title={t("lists.notFoundTitle")}
        text={t("lists.notFoundText")}
        action={
          <Link
            to="/lists"
            className="inline-flex h-12 items-center rounded-full bg-primary px-6 font-bold text-primary-foreground"
          >
            {t("lists.backToLists")}
          </Link>
        }
      />
    </div>
  );
}

function ListPage() {
  const { t } = useI18n();
  const { listId } = Route.useParams();
  const { data: lists } = useSuspenseQuery(listsQuery);
  const { data: tasks } = useSuspenseQuery(listTasksQuery(listId));
  const [adding, setAdding] = useState(false);
  const [editingList, setEditingList] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  const list = lists.find((l) => l.id === listId);
  const open = useMemo(() => rankTasks(tasks.filter((task) => !task.completed)), [tasks]);
  const completed = useMemo(
    () =>
      tasks
        .filter((task) => task.completed)
        .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? "")),
    [tasks],
  );

  // The list was deleted while this page was open.
  if (!list) return <ListNotFound />;
  const Icon = iconFor(list.icon);

  return (
    <div className={cn(colorClass(list.color), "mx-auto max-w-2xl")}>
      <Link
        to="/lists"
        className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-3 font-bold text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <ArrowLeft className="size-5" />
        {t("lists.title")}
      </Link>

      <div className="mt-2 mb-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-3xl bg-(--lc) p-4 text-(color:--lc-on) shadow-card">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-(--lc-soft) text-(color:--lc-ink)">
          <Icon className="size-6" />
        </span>
        <h1 className="truncate text-2xl font-semibold">{list.name}</h1>
        <button
          type="button"
          aria-label={t("lists.editNamed", { name: list.name })}
          onClick={() => setEditingList(true)}
          className="flex size-12 cursor-pointer items-center justify-center rounded-full hover:bg-(--lc-soft)/20 focus-visible:ring-3 focus-visible:ring-(color:--lc-on) focus-visible:outline-hidden"
        >
          <Pencil className="size-5" />
        </button>
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="size-8" />}
          title={t("task.emptyTitle")}
          text={t("task.emptyText")}
        />
      ) : open.length === 0 ? (
        <EmptyState
          icon={<PartyPopper className="size-8" />}
          title={t("task.allDoneTitle")}
          text={t("task.allDoneText")}
        />
      ) : (
        <ul className="space-y-3">
          {open.map((task) => (
            <TaskCard key={task.id} task={task} lists={lists} />
          ))}
        </ul>
      )}

      {completed.length > 0 ? (
        <Collapsible open={showCompleted} onOpenChange={setShowCompleted} className="mt-6">
          <CollapsibleTrigger className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-2xl bg-muted px-4 text-left font-bold text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden">
            {t("task.completedSection", { count: completed.length })}
            <ChevronDown
              className={cn("size-5 transition-transform", showCompleted && "rotate-180")}
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-3 space-y-3">
              {completed.map((task) => (
                <TaskCard key={task.id} task={task} lists={lists} />
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      <Fab onClick={() => setAdding(true)} />
      <TaskDialog open={adding} onOpenChange={setAdding} lists={lists} defaultListId={list.id} />
      <ListDialog
        open={editingList}
        onOpenChange={setEditingList}
        list={list}
        nextPosition={list.position}
      />
    </div>
  );
}
