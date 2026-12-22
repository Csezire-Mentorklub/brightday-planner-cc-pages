import { useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n, type TranslationKey } from "@/i18n";
import { colorClass, iconFor } from "@/lib/list-style";
import { durationFromSubtasks, effectiveDuration, type Importance } from "@/lib/ranking";
import { clockOf, dayOfMonth, weekdayOf } from "@/lib/recurrence";
import {
  changedTaskFields,
  createTask,
  updateTask,
  type EditScope,
  type ListRow,
  type SeriesInput,
  type TaskInput,
  type TaskWithSubtasks,
} from "@/lib/todo-data";
import { cn } from "@/lib/utils";

import { DeadlineFields, DurationField, fieldClass } from "./fields";
import { dialogClass } from "./ListDialog";
import { RepeatFields, type RepeatValue } from "./RepeatFields";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lists: ListRow[];
  defaultListId: string | undefined;
  task?: TaskWithSubtasks | undefined;
}

const IMPORTANCES: Importance[] = ["high", "medium", "low"];

export const importanceChip: Record<string, string> = {
  high: "bg-destructive/10 text-destructive",
  medium: "bg-warning/40 text-warning-foreground",
  low: "bg-muted text-muted-foreground",
};

export function TaskDialog({ open, onOpenChange, lists, defaultListId, task }: Props) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-2xl">
            {task ? t("task.editTitle") : t("task.newTitle")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("task.titlePlaceholder")}</DialogDescription>
        </DialogHeader>
        {open ? (
          <TaskForm
            lists={lists}
            defaultListId={defaultListId}
            task={task}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({
  lists,
  defaultListId,
  task,
  onDone,
}: Omit<Props, "open" | "onOpenChange"> & { onDone: () => void }) {
  const { t, formatDuration } = useI18n();
  const fallbackList = lists.find((l) => l.id === defaultListId)?.id ?? lists[0]?.id ?? "";

  const [title, setTitle] = useState(task?.title ?? "");
  const [listId, setListId] = useState(task?.list_id ?? fallbackList);
  const [importance, setImportance] = useState(task?.importance ?? "medium");
  const [date, setDate] = useState(task?.deadline_date ?? null);
  const [time, setTime] = useState(task?.deadline_time ?? null);
  const [duration, setDuration] = useState(task?.duration_minutes ?? null);
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [study, setStudy] = useState(task?.type === "study");
  const [showDetails, setShowDetails] = useState(Boolean(task));
  const series = task?.task_series?.active ? task.task_series : null;
  const [repeat, setRepeat] = useState<RepeatValue>({
    frequency: series?.frequency ?? "none",
    weekdays: series?.weekdays ?? [],
    intervalDays: series?.interval_days ?? 2,
    endDate: series?.end_date ?? null,
    missedPolicy: series?.missed_policy ?? "stay",
  });
  // Editing a repeating task: ask whether the change is for this occurrence or all future ones.
  const [askScope, setAskScope] = useState(false);

  const create = useTodoMutation(createTask, onDone);
  const update = useTodoMutation(updateTask, onDone);
  const pending = create.isPending || update.isPending;

  const list = lists.find((l) => l.id === listId);
  const computed = task && durationFromSubtasks(task) ? effectiveDuration(task) : null;

  function save(scope: EditScope | null) {
    const trimmed = title.trim();
    if (!trimmed || !listId) return;
    const repeating = repeat.frequency !== "none";
    // A repeating task needs a date to repeat from.
    const day = date ?? (repeating ? clockOf().today : null);
    const input: TaskInput = {
      title: trimmed,
      list_id: listId,
      importance,
      deadline_date: day,
      deadline_time: day ? time : null,
      duration_minutes: duration,
      notes: notes.trim(),
      type: study ? "study" : "normal",
    };
    const rule: SeriesInput | null =
      repeating && day
        ? {
            frequency: repeat.frequency,
            interval_days:
              repeat.frequency === "custom"
                ? Math.min(3650, Math.max(1, Math.round(repeat.intervalDays) || 1))
                : 1,
            weekdays:
              repeat.frequency === "weekly"
                ? repeat.weekdays.length > 0
                  ? repeat.weekdays
                  : [weekdayOf(day)]
                : [],
            month_day:
              repeat.frequency === "monthly"
                ? scope === "this" && series?.month_day
                  ? series.month_day
                  : dayOfMonth(day)
                : null,
            end_date: repeat.endDate,
            missed_policy: repeat.missedPolicy,
          }
        : null;

    if (!task) {
      create.mutate({ task: input, repeat: rule });
      return;
    }
    if (!scope && series && rule && Object.keys(changedTaskFields(task, input)).length > 0) {
      setAskScope(true);
      return;
    }
    update.mutate({ task, patch: input, repeat: rule, scope });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    save(null);
  }

  return (
    <form onSubmit={submit} className={cn("space-y-5", colorClass(list?.color ?? ""))}>
      <div className="space-y-1.5">
        <Label htmlFor="task-title" className="font-semibold">
          {t("task.title")}
        </Label>
        <Input
          id="task-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("task.titlePlaceholder")}
          maxLength={200}
          required
          autoFocus
          className={fieldClass}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="task-list" className="font-semibold">
          {t("task.list")}
        </Label>
        <Select value={listId} onValueChange={setListId}>
          <SelectTrigger id="task-list" className={cn(fieldClass, "border-(color:--lc)")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="rounded-xl">
            {lists.map((l) => {
              const Icon = iconFor(l.icon);
              return (
                <SelectItem key={l.id} value={l.id} className="min-h-11 rounded-lg text-base">
                  <span className={cn("flex items-center gap-2", colorClass(l.color))}>
                    <span className="flex size-6 items-center justify-center rounded-md bg-(--lc) text-(color:--lc-on)">
                      <Icon className="size-3.5" />
                    </span>
                    {l.name}
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {!task ? (
        <button
          type="button"
          aria-expanded={showDetails}
          onClick={() => setShowDetails((v) => !v)}
          className="flex min-h-11 cursor-pointer items-center gap-1 rounded-lg font-semibold text-(color:--lc-ink) focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          {showDetails ? t("task.fewerDetails") : t("task.moreDetails")}
          <ChevronDown className={cn("size-5 transition-transform", showDetails && "rotate-180")} />
        </button>
      ) : null}

      {showDetails ? (
        <div className="space-y-5">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("task.importance")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {IMPORTANCES.map((imp) => (
                <button
                  key={imp}
                  type="button"
                  aria-pressed={importance === imp}
                  onClick={() => setImportance(imp)}
                  className={cn(
                    "h-12 cursor-pointer rounded-xl border-2 border-transparent font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                    importanceChip[imp],
                    importance === imp ? "border-foreground" : "opacity-70",
                  )}
                >
                  {t(`task.imp.${imp}` as TranslationKey)}
                </button>
              ))}
            </div>
          </fieldset>

          <DeadlineFields
            date={date}
            time={time}
            onChange={(d, tm) => {
              setDate(d);
              setTime(tm);
            }}
          />

          <RepeatFields value={repeat} onChange={setRepeat} hasDate={date !== null} />

          {computed !== null ? (
            <div>
              <p className="mb-1.5 text-sm font-semibold">{t("task.duration")}</p>
              <p className="rounded-xl bg-(--lc-soft) px-4 py-3 text-(color:--lc-ink)">
                {t("task.durationFromSubtasks", { duration: formatDuration(computed) })}
              </p>
            </div>
          ) : (
            <DurationField value={duration} onChange={setDuration} />
          )}

          <div className="flex items-center justify-between gap-4 rounded-xl bg-muted px-4 py-3">
            <div>
              <Label htmlFor="task-study" className="text-base font-semibold">
                {t("task.study")}
              </Label>
              <p className="text-sm text-muted-foreground">{t("task.studyHelp")}</p>
            </div>
            <Switch id="task-study" checked={study} onCheckedChange={setStudy} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-notes" className="font-semibold">
              {t("task.notes")}
            </Label>
            <Textarea
              id="task-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("task.notesPlaceholder")}
              rows={3}
              className="rounded-xl bg-card text-base md:text-base"
            />
          </div>
        </div>
      ) : null}

      {askScope ? (
        <div
          role="group"
          aria-labelledby="task-scope-title"
          className="space-y-3 rounded-2xl bg-(--lc-soft) p-4"
        >
          <div>
            <p id="task-scope-title" className="text-lg font-bold text-(color:--lc-ink)">
              {t("repeat.scopeTitle")}
            </p>
            <p className="text-sm text-muted-foreground">{t("repeat.scopeHelp")}</p>
          </div>
          <Button
            type="button"
            disabled={pending}
            onClick={() => save("this")}
            className="h-12 w-full rounded-full bg-(--lc) text-base text-(color:--lc-on) hover:bg-(--lc)/90"
          >
            {t("repeat.scopeThis")}
          </Button>
          <Button
            type="button"
            disabled={pending}
            onClick={() => save("all")}
            className="h-12 w-full rounded-full bg-(--lc) text-base text-(color:--lc-on) hover:bg-(--lc)/90"
          >
            {t("repeat.scopeAll")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-12 w-full rounded-full bg-card text-base"
            onClick={() => setAskScope(false)}
          >
            {t("common.cancel")}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-12 rounded-full text-base"
            onClick={onDone}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={pending || !title.trim() || !listId}
            className="h-12 rounded-full bg-(--lc) text-base text-(color:--lc-on) hover:bg-(--lc)/90"
          >
            {t("common.save")}
          </Button>
        </div>
      )}
    </form>
  );
}
