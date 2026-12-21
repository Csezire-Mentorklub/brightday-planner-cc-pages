import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n";

export const fieldClass = "h-12 rounded-xl bg-card text-base md:text-base";

/** Hours + minutes; null when both are empty. */
export function DurationField({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const hours = value === null ? "" : String(Math.floor(value / 60));
  const minutes = value === null ? "" : String(value % 60);

  function update(h: string, m: string) {
    if (h === "" && m === "") return onChange(null);
    const total = Math.max(0, Number(h) || 0) * 60 + Math.max(0, Number(m) || 0);
    onChange(Math.min(total, 60 * 999));
  }

  return (
    <fieldset disabled={disabled} className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-semibold">{t("task.duration")}</legend>
      <div className="grid grid-cols-2 gap-3">
        <div className="relative">
          <Input
            id={`${id}-h`}
            type="number"
            inputMode="numeric"
            min={0}
            value={hours}
            onChange={(e) => update(e.target.value, minutes)}
            aria-label={`${t("task.duration")}: ${t("task.hours")}`}
            className={`${fieldClass} pr-14`}
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
            {t("task.hours")}
          </span>
        </div>
        <div className="relative">
          <Input
            id={`${id}-m`}
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            value={minutes}
            onChange={(e) => update(hours, e.target.value)}
            aria-label={`${t("task.duration")}: ${t("task.minutes")}`}
            className={`${fieldClass} pr-14`}
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
            {t("task.minutes")}
          </span>
        </div>
      </div>
    </fieldset>
  );
}

/** Date with an optional time; the time is only offered once a date is set. */
export function DeadlineFields({
  date,
  time,
  onChange,
}: {
  date: string | null;
  time: string | null;
  onChange: (date: string | null, time: string | null) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-d`} className="font-semibold">
          {t("task.deadlineDate")}
        </Label>
        <Input
          id={`${id}-d`}
          type="date"
          value={date ?? ""}
          onChange={(e) => onChange(e.target.value || null, e.target.value ? time : null)}
          className={fieldClass}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-t`} className="font-semibold">
          {t("task.deadlineTime")}
        </Label>
        <Input
          id={`${id}-t`}
          type="time"
          value={time ? time.slice(0, 5) : ""}
          disabled={!date}
          onChange={(e) => onChange(date, e.target.value || null)}
          className={fieldClass}
        />
      </div>
    </div>
  );
}
