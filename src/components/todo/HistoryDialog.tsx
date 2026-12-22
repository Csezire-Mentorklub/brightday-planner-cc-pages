import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n, type TranslationKey } from "@/i18n";
import { seriesHistoryQuery } from "@/lib/todo-data";
import { cn } from "@/lib/utils";

import { dialogClass } from "./ListDialog";

const statusChip: Record<string, string> = {
  completed: "bg-primary/10 text-primary",
  skipped: "bg-muted text-muted-foreground",
  missed: "bg-destructive/10 text-destructive",
};

/** Completed, skipped and missed occurrences of one repeating task. */
export function HistoryDialog({
  seriesId,
  title,
  open,
  onOpenChange,
}: {
  seriesId: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, formatDeadline } = useI18n();
  const history = useQuery({ ...seriesHistoryQuery(seriesId), enabled: open });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-2xl">{t("repeat.historyTitle")}</DialogTitle>
          <DialogDescription className="break-words">{title}</DialogDescription>
        </DialogHeader>

        {history.isPending ? (
          <div role="status" aria-label={t("common.loading")} className="space-y-2">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
        ) : history.isError ? (
          <div role="alert" className="space-y-3 text-center">
            <p className="text-muted-foreground">{t("common.loadErrorText")}</p>
            <Button className="h-12 rounded-full px-6 text-base" onClick={() => history.refetch()}>
              {t("common.retry")}
            </Button>
          </div>
        ) : history.data.length === 0 ? (
          <p className="rounded-2xl bg-muted px-4 py-6 text-center text-muted-foreground">
            {t("repeat.historyEmpty")}
          </p>
        ) : (
          <ul className="space-y-2">
            {history.data.map((row) => (
              <li
                key={row.id}
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-2"
              >
                <span className="font-semibold">{formatDeadline(row.due_date, null)}</span>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-sm font-semibold",
                    statusChip[row.status],
                  )}
                >
                  {t(`repeat.status.${row.status}` as TranslationKey)}
                </span>
              </li>
            ))}
          </ul>
        )}

        <Button
          type="button"
          variant="outline"
          className="h-12 rounded-full text-base"
          onClick={() => onOpenChange(false)}
        >
          {t("common.close")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
