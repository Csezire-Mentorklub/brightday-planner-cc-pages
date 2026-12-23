import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import { en, type Dictionary, type TranslationKey } from "./en";
import { hu } from "./hu";

export type Lang = "hu" | "en";
export type { TranslationKey };

const STORAGE_KEY = "teendok.lang";
const dictionaries: Record<Lang, Dictionary> = { en, hu };

let current: Lang | null = null;
const listeners = new Set<() => void>();

function isLang(value: unknown): value is Lang {
  return value === "hu" || value === "en";
}

function detect(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLang(stored)) return stored;
  } catch {
    // storage unavailable: fall through to the browser language
  }
  return navigator.language.toLowerCase().startsWith("hu") ? "hu" : "en";
}

function getSnapshot(): Lang {
  current ??= detect();
  return current;
}

function getServerSnapshot(): Lang {
  return "en";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when the visitor picked a language themselves on this device. */
export function hasStoredLang(): boolean {
  try {
    return isLang(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function setLang(lang: Lang) {
  current = lang;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore: the choice still applies for this visit
  }
  listeners.forEach((l) => l());
}

export function translate(
  lang: Lang,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  let text: string = dictionaries[lang][key];
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

/** The name of a weekday (0 = Sunday ... 6 = Saturday). */
export function weekdayNameWith(locale: string, day: number, style: "short" | "long"): string {
  // 2024-01-07 was a Sunday.
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, 7 + day)),
  );
}

/** The locale used for dates and times: follows the chosen language. */
function localeFor(lang: Lang): string {
  if (lang === "hu") return "hu-HU";
  if (typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("en")) {
    return navigator.language;
  }
  return "en-GB";
}

export function formatDurationWith(lang: Lang, minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} ${translate(lang, "unit.h")}`);
  if (m > 0 || h === 0) parts.push(`${m} ${translate(lang, "unit.min")}`);
  return parts.join(" ");
}

export function useI18n() {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  );

  return useMemo(() => {
    const locale = localeFor(lang);
    return {
      lang,
      setLang,
      t,
      /** "YYYY-MM-DD" (+ optional "HH:MM[:SS]") in the local date and time format. */
      formatDeadline(date: string, time: string | null) {
        const [y = 1970, mo = 1, d = 1] = date.split("-").map(Number);
        if (time) {
          const [hh = 0, mm = 0] = time.split(":").map(Number);
          return new Intl.DateTimeFormat(locale, {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(y, mo - 1, d, hh, mm));
        }
        return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
          new Date(y, mo - 1, d),
        );
      },
      weekdayName(day: number, style: "short" | "long" = "short") {
        return weekdayNameWith(locale, day, style);
      },
      /** A full hour of the day, such as "07:00". */
      formatHour(hour: number) {
        return new Intl.DateTimeFormat(locale, {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "UTC",
        }).format(new Date(Date.UTC(2024, 0, 1, hour)));
      },
      /** A time of day, such as "14:30". */
      formatClock(value: Date | number) {
        return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(value);
      },
      /** A calendar day with its weekday, such as "Monday, 4 January". */
      formatDay(value: Date | number, style: "short" | "long" = "long") {
        return new Intl.DateTimeFormat(
          locale,
          style === "long"
            ? { weekday: "long", day: "numeric", month: "long" }
            : { weekday: "short", day: "numeric", month: "short" },
        ).format(value);
      },
      formatDuration(minutes: number) {
        return formatDurationWith(lang, minutes);
      },
    };
  }, [lang, t]);
}
