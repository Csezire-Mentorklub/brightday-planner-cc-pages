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

export type UpdateOutcome = { kind: "needsCode" } | { kind: "error"; key: TranslationKey };

/** How to answer an error from saving the new password. */
export function passwordUpdateOutcome(error: {
  code?: string | undefined;
  message?: string | undefined;
}): UpdateOutcome {
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  if (code === "reauthentication_not_valid") return { kind: "error", key: "settings.reauthWrong" };
  if (code === "reauthentication_needed") return { kind: "needsCode" };
  if (code === "same_password" || message.includes("different from the old")) {
    return { kind: "error", key: "settings.passwordSame" };
  }
  if (code === "weak_password" || message.includes("password")) {
    return { kind: "error", key: "auth.errWeak" };
  }
  return { kind: "error", key: "common.errorGeneric" };
}
