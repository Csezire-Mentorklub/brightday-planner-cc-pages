import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";

import { fieldClass } from "@/components/todo/fields";
import { dialogClass } from "@/components/todo/ListDialog";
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
import { useI18n } from "@/i18n";
import { atTime, dayKey, minutesOf, type Interval } from "@/lib/planner";

export interface SlotTarget extends Interval {
  heading: string;
  title: string;
}

interface Props {
  target: SlotTarget | null;
  busy?: boolean;
  onSave: (slot: Interval) => void;
  onRemove?: () => void;
  onClose: () => void;
}

/** Moves a planned block or a suggestion to another day or time; the length stays. */
export function SlotDialog({ target, busy, onSave, onRemove, onClose }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={dialogClass}>
        {target ? (
          <SlotForm
            key={`${target.start}-${target.end}`}
            target={target}
            busy={busy}
            onSave={onSave}
            onRemove={onRemove}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function clockOf(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function SlotForm({
  target,
  busy,
  onSave,
  onRemove,
}: {
  target: SlotTarget;
  busy: boolean | undefined;
  onSave: (slot: Interval) => void;
  onRemove: (() => void) | undefined;
}) {
  const { t, formatDuration } = useI18n();
  const [date, setDate] = useState(() => dayKey(target.start));
  const [time, setTime] = useState(() => clockOf(target.start));
  const minutes = minutesOf(target);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!date || !time) return;
    const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
    const start = atTime(new Date(y, m - 1, d), time);
    onSave({ start, end: start + minutes * 60_000 });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <DialogHeader>
        <DialogTitle className="text-2xl">{target.heading}</DialogTitle>
        <DialogDescription className="text-base break-words">{target.title}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="slot-date" className="font-semibold">
            {t("cal.blockDate")}
          </Label>
          <Input
            id="slot-date"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={fieldClass}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="slot-time" className="font-semibold">
            {t("cal.blockStart")}
          </Label>
          <Input
            id="slot-time"
            type="time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={fieldClass}
          />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {t("cal.blockLength", { duration: formatDuration(minutes) })}
      </p>
      <div className="space-y-2">
        <Button type="submit" disabled={busy} className="h-12 w-full rounded-full text-base">
          {t("common.save")}
        </Button>
        {onRemove ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onRemove}
            className="h-12 w-full rounded-full border-destructive/40 text-base text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 />
            {t("cal.blockRemove")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
