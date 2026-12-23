import { TriangleAlert } from "lucide-react";

import { dialogClass } from "@/components/todo/ListDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/i18n";

export interface ConflictView {
  title: string;
  time: string;
  /** What the time overlaps: other planned tasks and calendar events. */
  overlapping: string[];
  /** A free slot to use instead, as text; null when none was found. */
  suggestion: string | null;
  /** True when the block already sits at this time, so nothing new would be saved. */
  existing: boolean;
}

interface Props {
  conflict: ConflictView | null;
  busy: boolean;
  onUseSuggestion: () => void;
  onChooseOther: () => void;
  onSaveAnyway: () => void;
  onClose: () => void;
}

/** Shown before a block is saved at a time that is already taken. */
export function ConflictDialog({
  conflict,
  busy,
  onUseSuggestion,
  onChooseOther,
  onSaveAnyway,
  onClose,
}: Props) {
  const { t } = useI18n();
  return (
    <Dialog open={conflict !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={dialogClass}>
        {conflict ? (
          <div className="space-y-5">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-2xl">
                <TriangleAlert className="size-6 shrink-0 text-destructive" />
                {t("clash.title")}
              </DialogTitle>
              <DialogDescription className="text-base break-words">
                {t("clash.text", { task: conflict.title, time: conflict.time })}
              </DialogDescription>
            </DialogHeader>
            <ul className="list-disc space-y-1 pl-5 font-semibold break-words">
              {conflict.overlapping.map((name, index) => (
                <li key={`${index}-${name}`}>{name}</li>
              ))}
            </ul>
            <div className="space-y-2">
              {conflict.suggestion ? (
                <Button
                  disabled={busy}
                  onClick={onUseSuggestion}
                  className="h-auto min-h-12 w-full rounded-full py-2 text-base whitespace-normal"
                >
                  {t("clash.useSuggested", { time: conflict.suggestion })}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">{t("conflict.none")}</p>
              )}
              <Button
                variant="outline"
                disabled={busy}
                onClick={onChooseOther}
                className="h-12 w-full rounded-full text-base"
              >
                {t("clash.other")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={onSaveAnyway}
                className="h-12 w-full rounded-full text-base"
              >
                {t(conflict.existing ? "clash.keep" : "clash.anyway")}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
