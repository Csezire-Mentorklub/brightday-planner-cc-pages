import { useState, type FormEvent } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  GraduationCap,
  History,
  ListChecks,
  Pencil,
  Plus,
  Repeat,
  SkipForward,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n, type TranslationKey } from "@/i18n";
import { daysLeft, effectiveDuration, isOverdue, subtaskAfterTask } from "@/lib/ranking";
import { nextAfter } from "@/lib/recurrence";
import {
  createSubtask,
  deleteSubtask,
  deleteTask,
  setTaskCompleted,
  skipOccurrence,
  updateSubtask,
  type ListRow,
  type SubtaskRow,
  type TaskWithSubtasks,
} from "@/lib/todo-data";
import { cn } from "@/lib/utils";

import { ConfirmDialog } from "./ConfirmDialog";
import { HistoryDialog } from "./HistoryDialog";
import { useRepeatLabel } from "./RepeatFields";
import { SubtaskDialog } from "./SubtaskDialog";
import { TaskDialog, importanceChip } from "./TaskDialog";

const chip = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold";

export function TaskCard({ task, lists }: { task: TaskWithSubtasks; lists: ListRow[] }) {
  const { t, formatDeadline, formatDuration } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingSubtask, setEditingSubtask] = useState<SubtaskRow | null>(null);
  const [newSubtask, setNewSubtask] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const repeatLabel = useRepeatLabel();

  const toggle = useTodoMutation(setTaskCompleted);
  const skip = useTodoMutation(skipOccurrence);
  const remove = useTodoMutation(deleteTask);
  const addSubtask = useTodoMutation(createSubtask, () => setNewSubtask(""));
  const toggleSubtask = useTodoMutation(updateSubtask);
  const removeSubtask = useTodoMutation(deleteSubtask);

  const overdue = !task.completed && isOverdue(task);
  const duration = effectiveDuration(task);
  const doneCount = task.subtasks.filter((s) => s.done).length;
  const remaining = task.deadline_date ? daysLeft(task.deadline_date) : null;
  const panelId = `task-panel-${task.id}`;
  const series = task.task_series;
  const canSkip = !task.completed && series !== null && nextAfter(series, task) !== null;

  function submitSubtask(e: FormEvent) {
    e.preventDefault();
    const title = newSubtask.trim();
    if (!title) return;
    const position = task.subtasks.reduce((max, s) => Math.max(max, s.position + 1), 0);
    addSubtask.mutate({ task_id: task.id, title, position });
  }

  return (
    <li
      className={cn(
        "overflow-hidden rounded-2xl border border-l-[6px] border-border border-l-(color:--lc) bg-card shadow-card",
        overdue && "border-destructive/60 border-l-destructive",
        task.completed && "opacity-75",
      )}
    >
      <div className="flex items-start">
        <button
          type="button"
          role="checkbox"
          aria-checked={task.completed}
          aria-label={t(task.completed ? "task.markOpen" : "task.markDone", { title: task.title })}
          disabled={toggle.isPending}
          onClick={() => toggle.mutate({ task, completed: !task.completed })}
          className="flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-2xl focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <span
            className={cn(
              "flex size-7 items-center justify-center rounded-full border-[2.5px] border-(color:--lc) transition-colors",
              task.completed && "bg-(--lc) text-(color:--lc-on)",
            )}
          >
            {task.completed ? <Check className="size-4" strokeWidth={3.5} /> : null}
          </span>
        </button>

        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((v) => !v)}
          className="grid min-h-14 min-w-0 flex-1 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-2xl py-3.5 pr-3 text-left focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <span className="min-w-0">
            <span
              className={cn(
                "block text-lg leading-snug font-bold break-words",
                task.completed && "text-muted-foreground line-through",
              )}
            >
              {task.title}
            </span>
            <span className="mt-2 flex flex-wrap gap-1.5">
              {overdue ? (
                <span className={cn(chip, "bg-destructive text-destructive-foreground")}>
                  <TriangleAlert className="size-3.5" />
                  {t("task.overdue")}
                </span>
              ) : null}
              <span className={cn(chip, importanceChip[task.importance])}>
                {t(`task.imp.${task.importance}` as TranslationKey)}
              </span>
              {task.type === "study" ? (
                <span className={cn(chip, "bg-(--lc) text-(color:--lc-on)")}>
                  <GraduationCap className="size-3.5" />
                  {t("task.studyBadge")}
                  {!task.completed && remaining !== null && remaining >= 0 ? (
                    <span>
                      ·{" "}
                      {remaining === 0
                        ? t("task.dueToday")
                        : t(remaining === 1 ? "task.daysLeft_one" : "task.daysLeft_other", {
                            count: remaining,
                          })}
                    </span>
                  ) : null}
                </span>
              ) : null}
              {task.deadline_date ? (
                <span
                  className={cn(
                    chip,
                    overdue
                      ? "bg-destructive/10 text-destructive"
                      : "bg-(--lc-soft) text-(color:--lc-ink)",
                  )}
                >
                  <CalendarDays className="size-3.5" />
                  {formatDeadline(task.deadline_date, task.deadline_time)}
                </span>
              ) : null}
              {series?.active ? (
                <span className={cn(chip, "bg-(--lc-soft) text-(color:--lc-ink)")}>
                  <Repeat className="size-3.5" />
                  {repeatLabel(series)}
                </span>
              ) : null}
              {duration !== null ? (
                <span className={cn(chip, "bg-muted text-muted-foreground")}>
                  <Clock className="size-3.5" />
                  {formatDuration(duration)}
                </span>
              ) : null}
              {task.subtasks.length > 0 ? (
                <span className={cn(chip, "bg-muted text-muted-foreground")}>
                  <ListChecks className="size-3.5" />
                  {doneCount}/{task.subtasks.length}
                </span>
              ) : null}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "mt-1 size-5 shrink-0 text-muted-foreground transition-transform",
              expanded && "rotate-180",
            )}
          />
        </button>
      </div>

      {expanded ? (
        <div id={panelId} className="space-y-4 border-t border-border bg-(--lc-soft)/50 p-4">
          <section>
            <h3 className="text-sm font-semibold text-muted-foreground">{t("task.notes")}</h3>
            <p className="mt-1 break-words whitespace-pre-wrap">
              {task.notes || <span className="text-muted-foreground">{t("task.noNotes")}</span>}
            </p>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-muted-foreground">{t("subtask.heading")}</h3>
            {task.subtasks.length === 0 ? (
              <p className="mt-1 text-muted-foreground">{t("subtask.none")}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {task.subtasks.map((sub) => {
                  const late = subtaskAfterTask(sub, task);
                  return (
                    <li key={sub.id} className="rounded-xl bg-card">
                      <div className="flex items-start">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={sub.done}
                          aria-label={t(sub.done ? "subtask.markOpen" : "subtask.markDone", {
                            title: sub.title,
                          })}
                          onClick={() =>
                            toggleSubtask.mutate({ id: sub.id, patch: { done: !sub.done } })
                          }
                          className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-xl focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
                        >
                          <span
                            className={cn(
                              "flex size-6 items-center justify-center rounded-lg border-[2.5px] border-(color:--lc)",
                              sub.done && "bg-(--lc) text-(color:--lc-on)",
                            )}
                          >
                            {sub.done ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
                          </span>
                        </button>
                        <div className="min-w-0 flex-1 py-3">
                          <p
                            className={cn(
                              "font-semibold break-words",
                              sub.done && "text-muted-foreground line-through",
                            )}
                          >
                            {sub.title}
                          </p>
                          {sub.deadline_date || sub.duration_minutes !== null ? (
                            <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                              {sub.deadline_date ? (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarDays className="size-3.5" />
                                  {formatDeadline(sub.deadline_date, sub.deadline_time)}
                                </span>
                              ) : null}
                              {sub.duration_minutes !== null ? (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="size-3.5" />
                                  {formatDuration(sub.duration_minutes)}
                                </span>
                              ) : null}
                            </p>
                          ) : null}
                          {late ? (
                            <p className="mt-1 inline-flex items-center gap-1 rounded-lg bg-warning/40 px-2 py-0.5 text-sm font-semibold text-warning-foreground">
                              <TriangleAlert className="size-3.5 shrink-0" />
                              {t("subtask.lateWarning")}
                            </p>
                          ) : null}
                          {sub.notes ? (
                            <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted-foreground">
                              {sub.notes}
                            </p>
                          ) : null}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={t("subtask.editNamed", { title: sub.title })}
                          onClick={() => setEditingSubtask(sub)}
                          className="size-11 shrink-0 rounded-xl text-muted-foreground"
                        >
                          <Pencil />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={t("subtask.deleteNamed", { title: sub.title })}
                          onClick={() => removeSubtask.mutate(sub.id)}
                          className="size-11 shrink-0 rounded-xl text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <form onSubmit={submitSubtask} className="mt-2 flex gap-2">
              <Input
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                placeholder={t("subtask.addPlaceholder")}
                aria-label={t("subtask.addPlaceholder")}
                maxLength={200}
                className="h-12 rounded-xl bg-card text-base md:text-base"
              />
              <Button
                type="submit"
                aria-label={t("subtask.add")}
                disabled={addSubtask.isPending || !newSubtask.trim()}
                className="size-12 shrink-0 rounded-xl bg-(--lc) text-(color:--lc-on) hover:bg-(--lc)/90"
              >
                <Plus className="size-5" />
              </Button>
            </form>
          </section>

          {series ? (
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!canSkip || skip.isPending}
                className="h-12 rounded-full bg-card text-base"
                onClick={() => skip.mutate(task)}
              >
                <SkipForward />
                {t("repeat.skip")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-full bg-card text-base"
                onClick={() => setShowHistory(true)}
              >
                <History />
                {t("repeat.history")}
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-full bg-card text-base"
              onClick={() => setEditing(true)}
            >
              <Pencil />
              {t("common.edit")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-full bg-card text-base text-destructive hover:text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 />
              {t("common.delete")}
            </Button>
          </div>
        </div>
      ) : null}

      <TaskDialog
        open={editing}
        onOpenChange={setEditing}
        lists={lists}
        defaultListId={task.list_id}
        task={task}
      />
      {series ? (
        <HistoryDialog
          seriesId={series.id}
          title={task.title}
          open={showHistory}
          onOpenChange={setShowHistory}
        />
      ) : null}
      <SubtaskDialog subtask={editingSubtask} task={task} onClose={() => setEditingSubtask(null)} />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("task.deleteTitle")}
        text={t("task.deleteText", { title: task.title })}
        onConfirm={() => remove.mutate(task.id)}
      />
    </li>
  );
}
