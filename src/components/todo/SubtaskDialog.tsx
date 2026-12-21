import { useState, type FormEvent } from "react";
import { TriangleAlert } from "lucide-react";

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
import { Textarea } from "@/components/ui/textarea";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n } from "@/i18n";
import { subtaskAfterTask } from "@/lib/ranking";
import { updateSubtask, type SubtaskRow, type TaskRow } from "@/lib/todo-data";

import { DeadlineFields, DurationField, fieldClass } from "./fields";
import { dialogClass } from "./ListDialog";

interface Props {
  subtask: SubtaskRow | null;
  task: TaskRow;
  onClose: () => void;
}

export function SubtaskDialog({ subtask, task, onClose }: Props) {
  const { t } = useI18n();
  return (
    <Dialog open={subtask !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-2xl">{t("subtask.editTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{task.title}</DialogDescription>
        </DialogHeader>
        {subtask ? <SubtaskForm subtask={subtask} task={task} onDone={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function SubtaskForm({
  subtask,
  task,
  onDone,
}: {
  subtask: SubtaskRow;
  task: TaskRow;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(subtask.title);
  const [date, setDate] = useState(subtask.deadline_date);
  const [time, setTime] = useState(subtask.deadline_time);
  const [duration, setDuration] = useState(subtask.duration_minutes);
  const [notes, setNotes] = useState(subtask.notes);

  const update = useTodoMutation(updateSubtask, onDone);
  const late = subtaskAfterTask({ deadline_date: date, deadline_time: time }, task);

  function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    update.mutate({
      id: subtask.id,
      patch: {
        title: trimmed,
        deadline_date: date,
        deadline_time: date ? time : null,
        duration_minutes: duration,
        notes: notes.trim(),
      },
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="subtask-title" className="font-semibold">
          {t("task.title")}
        </Label>
        <Input
          id="subtask-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          required
          className={fieldClass}
        />
      </div>

      <div className="space-y-2">
        <DeadlineFields
          date={date}
          time={time}
          onChange={(d, tm) => {
            setDate(d);
            setTime(tm);
          }}
        />
        {late ? (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-xl bg-warning/40 px-3 py-2 text-sm font-semibold text-warning-foreground"
          >
            <TriangleAlert className="size-4 shrink-0" />
            {t("subtask.lateWarning")}
          </p>
        ) : null}
      </div>

      <DurationField value={duration} onChange={setDuration} />

      <div className="space-y-1.5">
        <Label htmlFor="subtask-notes" className="font-semibold">
          {t("task.notes")}
        </Label>
        <Textarea
          id="subtask-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t("task.notesPlaceholder")}
          rows={3}
          className="rounded-xl bg-card text-base md:text-base"
        />
      </div>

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
          disabled={update.isPending || !title.trim()}
          className="h-12 rounded-full bg-(--lc) text-base text-(color:--lc-on) hover:bg-(--lc)/90"
        >
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
