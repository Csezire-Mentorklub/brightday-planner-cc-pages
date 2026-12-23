import { Check, TriangleAlert, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { colorClass } from "@/lib/list-style";
import { HORIZON_DAYS, type Suggestion } from "@/lib/planner";

export interface PlanItem {
  suggestion: Suggestion;
  title: string;
  color: string;
  /** The deadline as text, when the suggestion is after it. */
  lateDeadline: string | null;
}

export interface UnfitItem {
  key: string;
  title: string;
  minutes: number;
}

interface Props {
  items: PlanItem[];
  unfit: UnfitItem[];
  busy: boolean;
  onAccept: (suggestion: Suggestion) => void;
  onMove: (suggestion: Suggestion) => void;
  onReject: (suggestion: Suggestion) => void;
  onAcceptAll: () => void;
  onDiscard: () => void;
}

export function PlanPanel({
  items,
  unfit,
  busy,
  onAccept,
  onMove,
  onReject,
  onAcceptAll,
  onDiscard,
}: Props) {
  const { t, formatClock, formatDay, formatDuration } = useI18n();
  return (
    <section
      aria-labelledby="plan-heading"
      className="mb-4 rounded-3xl border-2 border-dashed border-primary/50 bg-card p-4 shadow-card"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div>
          <h2 id="plan-heading" className="text-xl font-black">
            {t("plan.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("plan.help")}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("plan.discard")}
          onClick={onDiscard}
          className="size-11 rounded-full"
        >
          <X className="size-5" />
        </Button>
      </div>

      {items.length === 0 && unfit.length === 0 ? (
        <p className="mt-3 font-semibold">{t("plan.nothing")}</p>
      ) : null}

      {unfit.length > 0 ? (
        <div role="alert" className="mt-3 rounded-2xl bg-destructive/10 p-3 text-destructive">
          <p className="flex items-center gap-2 font-black">
            <TriangleAlert className="size-5 shrink-0" />
            {t("plan.unfitTitle")}
          </p>
          <ul className="mt-1 space-y-1 text-sm font-semibold">
            {unfit.map((item) => (
              <li key={item.key}>
                {t("plan.unfit", {
                  title: item.title,
                  duration: formatDuration(item.minutes),
                  days: HORIZON_DAYS,
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {items.length > 0 ? (
        <>
          <ul className="mt-3 space-y-2">
            {items.map(({ suggestion, title, color, lateDeadline }) => (
              <li
                key={suggestion.key}
                className={`${colorClass(color)} rounded-2xl border border-l-[6px] border-border border-l-(color:--lc) bg-(--lc-soft) p-3`}
              >
                <p className="font-bold break-words">{title}</p>
                <p className="text-sm font-semibold text-(color:--lc-ink)">
                  {formatDay(suggestion.start, "short")}, {formatClock(suggestion.start)}–
                  {formatClock(suggestion.end)}
                  {suggestion.parts > 1
                    ? ` · ${t("plan.part", { part: suggestion.part, parts: suggestion.parts })}`
                    : null}
                </p>
                {lateDeadline ? (
                  <p className="mt-1 flex items-start gap-1.5 text-sm font-bold text-destructive">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                    {t("plan.late", { deadline: lateDeadline })}
                  </p>
                ) : null}
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Button
                    disabled={busy}
                    aria-label={t("plan.acceptNamed", { title })}
                    onClick={() => onAccept(suggestion)}
                    className="h-11 rounded-full px-2"
                  >
                    {t("plan.accept")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    aria-label={t("plan.moveNamed", { title })}
                    onClick={() => onMove(suggestion)}
                    className="h-11 rounded-full bg-card px-2"
                  >
                    {t("plan.move")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    aria-label={t("plan.rejectNamed", { title })}
                    onClick={() => onReject(suggestion)}
                    className="h-11 rounded-full bg-card px-2"
                  >
                    {t("plan.reject")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Button
            disabled={busy}
            onClick={onAcceptAll}
            className="mt-3 h-12 w-full rounded-full text-base"
          >
            <Check />
            {t("plan.acceptAll")}
          </Button>
        </>
      ) : null}
    </section>
  );
}
