import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n, type TranslationKey } from "@/i18n";
import type { SeriesRow } from "@/lib/todo-data";
import { cn } from "@/lib/utils";

import { fieldClass } from "./fields";

export interface RepeatValue {
  /** "none" or one of the repeat frequencies. */
  frequency: string;
  weekdays: number[];
  intervalDays: number;
  endDate: string | null;
  missedPolicy: string;
}

const FREQUENCIES = ["none", "daily", "weekly", "monthly", "custom"] as const;
/** Monday first; 0 = Sunday. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const POLICIES = [
  { id: "stay", label: "repeat.missedStay" },
  { id: "skip", label: "repeat.missedSkip" },
] as const;

/** A short description of a repeat rule, such as "Weekly: Mon, Thu". */
export function useRepeatLabel() {
  const { t, weekdayName } = useI18n();
  return (series: Pick<SeriesRow, "frequency" | "weekdays" | "interval_days">) => {
    switch (series.frequency) {
      case "weekly":
        return t("repeat.chipWeekly", {
          days: WEEK_ORDER.filter((d) => series.weekdays.includes(d))
            .map((d) => weekdayName(d))
            .join(", "),
        });
      case "monthly":
        return t("repeat.chipMonthly");
      case "custom":
        return t("repeat.chipCustom", { count: series.interval_days });
      default:
        return t("repeat.chipDaily");
    }
  };
}

export function RepeatFields({
  value,
  onChange,
  hasDate,
}: {
  value: RepeatValue;
  onChange: (value: RepeatValue) => void;
  hasDate: boolean;
}) {
  const { t, weekdayName } = useI18n();
  const id = useId();
  const repeating = value.frequency !== "none";

  function toggleDay(day: number) {
    const weekdays = value.weekdays.includes(day)
      ? value.weekdays.filter((d) => d !== day)
      : [...value.weekdays, day];
    onChange({ ...value, weekdays });
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border p-4">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-f`} className="font-semibold">
          {t("repeat.label")}
        </Label>
        <Select
          value={value.frequency}
          onValueChange={(frequency) => onChange({ ...value, frequency })}
        >
          <SelectTrigger id={`${id}-f`} className={fieldClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="rounded-xl">
            {FREQUENCIES.map((f) => (
              <SelectItem key={f} value={f} className="min-h-11 rounded-lg text-base">
                {t(`repeat.${f}` as TranslationKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {repeating && !hasDate ? (
          <p className="text-sm text-muted-foreground">{t("repeat.needsDate")}</p>
        ) : null}
      </div>

      {value.frequency === "weekly" ? (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t("repeat.weekdays")}</legend>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEK_ORDER.map((day) => {
              const on = value.weekdays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={on}
                  aria-label={weekdayName(day, "long")}
                  onClick={() => toggleDay(day)}
                  className={cn(
                    "h-11 cursor-pointer rounded-xl border-2 border-transparent bg-muted text-sm font-bold text-muted-foreground transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                    on && "border-(color:--lc) bg-(--lc) text-(color:--lc-on)",
                  )}
                >
                  {weekdayName(day)}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      {value.frequency === "custom" ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-i`} className="font-semibold">
            {t("repeat.intervalLabel")}
          </Label>
          <div className="relative">
            <Input
              id={`${id}-i`}
              type="number"
              inputMode="numeric"
              min={1}
              max={3650}
              value={value.intervalDays || ""}
              onChange={(e) => onChange({ ...value, intervalDays: Number(e.target.value) || 0 })}
              className={`${fieldClass} pr-16`}
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
              {t("repeat.intervalUnit")}
            </span>
          </div>
        </div>
      ) : null}

      {repeating ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-e`} className="font-semibold">
              {t("repeat.endDate")}{" "}
              <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
            </Label>
            <Input
              id={`${id}-e`}
              type="date"
              value={value.endDate ?? ""}
              onChange={(e) => onChange({ ...value, endDate: e.target.value || null })}
              className={fieldClass}
            />
            <p className="text-sm text-muted-foreground">{t("repeat.endDateHelp")}</p>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("repeat.missedLabel")}</legend>
            <div className="space-y-2">
              {POLICIES.map(({ id: policy, label }) => {
                const on = value.missedPolicy === policy;
                return (
                  <button
                    key={policy}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChange({ ...value, missedPolicy: policy })}
                    className={cn(
                      "grid min-h-12 w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border-2 border-border px-3 py-2 text-left font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                      on && "border-(color:--lc) bg-(--lc-soft) text-(color:--lc-ink)",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-5 items-center justify-center rounded-full border-2 border-muted-foreground",
                        on && "border-(color:--lc)",
                      )}
                    >
                      {on ? <span className="size-2.5 rounded-full bg-(--lc)" /> : null}
                    </span>
                    {t(label)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </>
      ) : null}
    </div>
  );
}
