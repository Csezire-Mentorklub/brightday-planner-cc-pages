import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { fieldClass } from "@/components/todo/fields";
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
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n } from "@/i18n";
import type { Json } from "@/integrations/supabase/types";
import { parseAvailability, type Availability, type DayHours } from "@/lib/planner";
import { profileQuery, updateProfile } from "@/lib/todo-data";

// Monday first.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const MAX_OPTIONS = Array.from({ length: 24 }, (_, i) => (i + 1) * 30);

export function AvailabilitySettings() {
  const { data: profile } = useQuery(profileQuery);
  if (!profile) return null;
  return (
    <AvailabilityForm
      initial={parseAvailability(profile.availability)}
      dailyMax={profile.daily_max_minutes}
    />
  );
}

function AvailabilityForm({ initial, dailyMax }: { initial: Availability; dailyMax: number }) {
  const { t, weekdayName, formatDuration } = useI18n();
  const save = useTodoMutation(updateProfile);
  // Typed values show at once; they are saved as soon as they are valid.
  const [hours, setHours] = useState(initial);

  function change(day: number, patch: Partial<DayHours>) {
    const next = hours.map((d, i) => (i === day ? { ...d, ...patch } : d));
    setHours(next);
    const changed = next[day];
    if (!changed || !changed.start || !changed.end) return;
    if (changed.start >= changed.end) {
      toast.error(t("settings.hoursInvalid"));
      return;
    }
    if (next.every((d) => d.start < d.end)) {
      save.mutate({ availability: next as unknown as NonNullable<Json> });
    }
  }

  const options = MAX_OPTIONS.includes(dailyMax)
    ? MAX_OPTIONS
    : [...MAX_OPTIONS, dailyMax].sort((a, b) => a - b);

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card p-5 shadow-card">
      <h2 className="text-xl font-black">{t("settings.planning")}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{t("settings.planningHelp")}</p>

      <ul className="mt-3 divide-y divide-border">
        {DAY_ORDER.map((day) => {
          const value = hours[day];
          if (!value) return null;
          const name = weekdayName(day, "long");
          return (
            <li key={day} className="py-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <Label htmlFor={`avail-${day}`} className="text-base font-semibold capitalize">
                  {name}
                </Label>
                <Switch
                  id={`avail-${day}`}
                  aria-label={t("settings.availableOn", { day: name })}
                  checked={value.on}
                  onCheckedChange={(on) => change(day, { on })}
                />
              </div>
              {value.on ? (
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <Input
                    type="time"
                    step={900}
                    aria-label={t("settings.from", { day: name })}
                    value={value.start}
                    onChange={(e) => change(day, { start: e.target.value })}
                    className={fieldClass}
                  />
                  <Input
                    type="time"
                    step={900}
                    aria-label={t("settings.to", { day: name })}
                    value={value.end}
                    onChange={(e) => change(day, { end: e.target.value })}
                    className={fieldClass}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="mt-3 space-y-1.5">
        <Label htmlFor="daily-max" className="font-semibold">
          {t("settings.dailyMax")}
        </Label>
        <Select
          value={String(dailyMax)}
          onValueChange={(value) => save.mutate({ daily_max_minutes: Number(value) })}
        >
          <SelectTrigger id="daily-max" className={fieldClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-72 rounded-xl">
            {options.map((minutes) => (
              <SelectItem
                key={minutes}
                value={String(minutes)}
                className="min-h-11 rounded-lg text-base"
              >
                {formatDuration(minutes)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </section>
  );
}
