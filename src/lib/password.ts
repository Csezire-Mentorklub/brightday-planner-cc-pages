// Rules for a new password (sign-up, settings, reset link) and for answering the
// server when it refuses one.
import type { TranslationKey } from "@/i18n";
import { isPwnedPassword } from "@/lib/pwned";

// Keep these in step with the Supabase project's password requirements
// (Authentication → Email: minimum length, lowercase + uppercase + digits).
export const MIN_PASSWORD_LENGTH = 10;

/** What breaks the password rules, or null when it meets them. */
export function newPasswordProblem(password: string): TranslationKey | null {
  if (password.length < MIN_PASSWORD_LENGTH) return "auth.weakLength";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "auth.weakCharacters";
  }
  return null;
}

/**
 * The rules first, then the data-leak check. A leak check that cannot be made
 * does not block the password.
 */
export async function newPasswordRefusal(
  password: string,
  isPwned: (password: string) => Promise<boolean | null> = isPwnedPassword,
): Promise<TranslationKey | null> {
  const problem = newPasswordProblem(password);
  if (problem) return problem;
  return (await isPwned(password)) === true ? "auth.weakPwned" : null;
}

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
  const problem = newPasswordProblem(form.next);
  if (problem) return problem;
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
