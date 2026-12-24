// Pure rules for setting or changing the password from the settings page.
import type { TranslationKey } from "@/i18n";

export const MIN_PASSWORD_LENGTH = 8;

/** "set" for accounts made with Google only (no password yet), "change" for email accounts. */
export type PasswordMode = "set" | "change";

export function passwordMode(providers: unknown): PasswordMode {
  return Array.isArray(providers) && providers.includes("email") ? "change" : "set";
}

export interface PasswordForm {
  mode: PasswordMode;
  current: string;
  next: string;
  confirm: string;
}

/** What is wrong with the form before anything is sent, or null when it can be saved. */
export function passwordFormProblem(form: PasswordForm): TranslationKey | null {
  if (form.mode === "change" && form.current === "") return "settings.currentMissing";
  if (form.next.length < MIN_PASSWORD_LENGTH) return "auth.passwordMin";
  if (form.next !== form.confirm) return "settings.passwordMismatch";
  return null;
}

export type UpdateOutcome = { kind: "needsCode" } | { kind: "error"; keys: TranslationKey[] };

const WEAK_REASON_KEYS: Record<string, TranslationKey> = {
  length: "auth.weakLength",
  characters: "auth.weakCharacters",
  pwned: "auth.weakPwned",
};

/** The server's own reasons for a rejected password, one message each. */
export function weakPasswordKeys(reasons: unknown): TranslationKey[] {
  const keys = Array.isArray(reasons)
    ? reasons.flatMap((reason) => {
        const key = typeof reason === "string" ? WEAK_REASON_KEYS[reason] : undefined;
        return key ? [key] : [];
      })
    : [];
  return keys.length > 0 ? [...new Set(keys)] : ["auth.errWeak"];
}

/** How to answer an error from saving a new password. */
export function passwordUpdateOutcome(error: {
  code?: string | undefined;
  reasons?: unknown;
}): UpdateOutcome {
  switch (error.code) {
    case "reauthentication_needed":
      return { kind: "needsCode" };
    case "reauthentication_not_valid":
      return { kind: "error", keys: ["settings.reauthWrong"] };
    // The server asks for the current password with every change (a Supabase setting).
    case "current_password_required":
      return { kind: "error", keys: ["settings.currentMissing"] };
    case "current_password_mismatch":
      return { kind: "error", keys: ["settings.currentWrong"] };
    case "same_password":
      return { kind: "error", keys: ["settings.passwordSame"] };
    case "weak_password":
      return { kind: "error", keys: weakPasswordKeys(error.reasons) };
    default:
      return { kind: "error", keys: ["common.errorGeneric"] };
  }
}
