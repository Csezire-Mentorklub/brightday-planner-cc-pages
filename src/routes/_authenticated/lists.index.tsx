import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ListPlus, Pencil, Plus, Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/todo/ConfirmDialog";
import { Fab } from "@/components/todo/Fab";
import { ListDialog } from "@/components/todo/ListDialog";
import { EmptyState, LoadError, LoadingCards } from "@/components/todo/StatusScreens";
import { TaskDialog } from "@/components/todo/TaskDialog";
import { Button } from "@/components/ui/button";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n } from "@/i18n";
import { colorClass, iconFor } from "@/lib/list-style";
import { isOverdue } from "@/lib/ranking";
import {
  deleteList,
  listsQuery,
  openTasksQuery,
  profileQuery,
  reorderLists,
  type ListRow,
} from "@/lib/todo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/lists/")({
  head: () => ({
    meta: [
      { title: "My lists — Teendők" },
      { name: "description", content: "All your to-do lists with open and overdue task counts." },
      { property: "og:title", content: "My lists — Teendők" },
      { property: "og:description", content: "All your to-do lists with open and overdue task counts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(listsQuery),
      context.queryClient.ensureQueryData(openTasksQuery),
      context.queryClient.ensureQueryData(profileQuery),
    ]),
  component: ListsHome,
  pendingComponent: () => <LoadingCards />,
  errorComponent: ListsError,
  notFoundComponent: () => null,
});

function ListsError({ reset }: ErrorComponentProps) {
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

function ListsHome() {
  const { t } = useI18n();
  const { data: lists } = useSuspenseQuery(listsQuery);
  const { data: openTasks } = useSuspenseQuery(openTasksQuery);
  const { data: profile } = useSuspenseQuery(profileQuery);

  const [managing, setManaging] = useState(false);
  const [listDialog, setListDialog] = useState<{ open: boolean; list?: ListRow }>({ open: false });
  const [deleting, setDeleting] = useState<ListRow | null>(null);
  const [adding, setAdding] = useState(false);

  const reorder = useTodoMutation(reorderLists);
  const remove = useTodoMutation(deleteList);

  const counts = useMemo(() => {
    const now = new Date();
    const map = new Map<string, { open: number; overdue: number }>();
    for (const task of openTasks) {
      const entry = map.get(task.list_id) ?? { open: 0, overdue: 0 };
      entry.open += 1;
      if (isOverdue(task, now)) entry.overdue += 1;
      map.set(task.list_id, entry);
    }
    return map;
  }, [openTasks]);

  const nextPosition = lists.reduce((max, l) => Math.max(max, l.position + 1), 0);

  function move(index: number, delta: -1 | 1) {
    const ids = lists.map((l) => l.id);
    const target = index + delta;
    const a = ids[index];
    const b = ids[target];
    if (a === undefined || b === undefined) return;
    ids[index] = b;
    ids[target] = a;
    reorder.mutate(ids);
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">{t("lists.title")}</h1>
        {lists.length > 0 ? (
          <Button
            variant={managing ? "default" : "outline"}
            className="h-11 rounded-full px-4 text-base"
            onClick={() => setManaging((v) => !v)}
          >
            {managing ? null : <Pencil />}
            {managing ? t("lists.reorderDone") : t("lists.reorder")}
          </Button>
        ) : null}
      </div>

      {lists.length === 0 ? (
        <div className="pt-6">
          <EmptyState
            icon={<ListPlus className="size-8" />}
            title={t("lists.emptyTitle")}
            text={t("lists.emptyText")}
            action={
              <Button
                className="h-12 rounded-full px-6 text-base"
                onClick={() => setListDialog({ open: true })}
              >
                <Plus />
                {t("lists.createFirst")}
              </Button>
            }
          />
        </div>
      ) : (
        <ul className={cn("grid gap-3", !managing && "sm:grid-cols-2 lg:grid-cols-3")}>
          {lists.map((list, index) => {
            const Icon = iconFor(list.icon);
            const count = counts.get(list.id) ?? { open: 0, overdue: 0 };
            const body = (
              <>
                <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-(--lc) text-(color:--lc-on)">
                  <Icon className="size-7" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-display text-xl font-semibold">
                    {list.name}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1.5 text-sm font-bold">
                    <span className="rounded-full bg-card px-2.5 py-0.5 text-(color:--lc-ink)">
                      {count.open === 0
                        ? t("lists.allDone")
                        : t("lists.open", { count: count.open })}
                    </span>
                    {count.overdue > 0 ? (
                      <span className="rounded-full bg-destructive px-2.5 py-0.5 text-destructive-foreground">
                        {t("lists.overdue", { count: count.overdue })}
                      </span>
                    ) : null}
                  </span>
                </span>
              </>
            );
            const cardClass =
              "rounded-3xl border border-(color:--lc)/25 bg-(--lc-soft) shadow-card";
            return (
              <li key={list.id} className={cn(colorClass(list.color), cardClass)}>
                {managing ? (
                  <div className="p-3">
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 p-1">
                      {body}
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-2">
                      <Button
                        variant="outline"
                        aria-label={t("lists.moveUp", { name: list.name })}
                        disabled={index === 0 || reorder.isPending}
                        onClick={() => move(index, -1)}
                        className="h-12 rounded-xl bg-card"
                      >
                        <ArrowUp className="size-5" />
                      </Button>
                      <Button
                        variant="outline"
                        aria-label={t("lists.moveDown", { name: list.name })}
                        disabled={index === lists.length - 1 || reorder.isPending}
                        onClick={() => move(index, 1)}
                        className="h-12 rounded-xl bg-card"
                      >
                        <ArrowDown className="size-5" />
                      </Button>
                      <Button
                        variant="outline"
                        aria-label={t("lists.editNamed", { name: list.name })}
                        onClick={() => setListDialog({ open: true, list })}
                        className="h-12 rounded-xl bg-card"
                      >
                        <Pencil className="size-5" />
                      </Button>
                      <Button
                        variant="outline"
                        aria-label={t("lists.deleteNamed", { name: list.name })}
                        onClick={() => setDeleting(list)}
                        className="h-12 rounded-xl bg-card text-destructive hover:text-destructive"
                      >
                        <Trash2 className="size-5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Link
                    to="/lists/$listId"
                    params={{ listId: list.id }}
                    className="grid min-h-24 grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-3xl p-4 transition-transform hover:scale-[1.01] focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden active:scale-[0.99]"
                  >
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setListDialog({ open: true })}
              className="flex min-h-24 w-full cursor-pointer items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-input text-lg font-bold text-muted-foreground transition-colors hover:border-primary hover:text-primary focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
            >
              <Plus className="size-6" />
              {t("lists.create")}
            </button>
          </li>
        </ul>
      )}

      {lists.length > 0 ? <Fab onClick={() => setAdding(true)} /> : null}

      <TaskDialog
        open={adding}
        onOpenChange={setAdding}
        lists={lists}
        defaultListId={profile?.last_list_id ?? undefined}
      />
      <ListDialog
        open={listDialog.open}
        onOpenChange={(open) => setListDialog((s) => ({ ...s, open }))}
        list={listDialog.list}
        nextPosition={nextPosition}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("lists.deleteTitle")}
        text={t("lists.deleteText", { name: deleting?.name ?? "" })}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}
