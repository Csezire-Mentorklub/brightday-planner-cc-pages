import { useEffect, useId, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { fieldClass } from "@/components/todo/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n, type TranslationKey } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";
import {
  MIN_PASSWORD_LENGTH,
  newPasswordRefusal,
  passwordFormProblem,
  passwordMode,
  passwordUpdateOutcome,
  type PasswordMode,
} from "@/lib/password";

/** Set a first password (Google-only accounts) or change the current one, while signed in. */
export function PasswordSettings({ email }: { email: string }) {
  const { t } = useI18n();
  const id = useId();
  const [mode, setMode] = useState<PasswordMode | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TranslationKey[] | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active) setMode(passwordMode(data.user?.app_metadata.providers));
    });
    return () => {
      active = false;
    };
  }, []);

  if (!mode) return null;

  function reset() {
    setCurrent("");
    setNext("");
    setConfirm("");
    setCode("");
    setNeedsCode(false);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!mode) return;
    setError(null);
    const problem = passwordFormProblem({ mode, current, next, confirm });
    if (problem) return setError([problem]);

    setBusy(true);
    try {
      const refusal = await newPasswordRefusal(next);
      if (refusal) return setError([refusal]);

      if (mode === "change" && !needsCode) {
        const { error: wrong } = await supabase.auth.signInWithPassword({
          email,
          password: current,
        });
        if (wrong) return setError(["settings.currentWrong"]);
      }

      // The server may require the current password with every change, so send it along.
      const { error: failed } = await supabase.auth.updateUser({
        password: next,
        ...(mode === "change" ? { current_password: current } : {}),
        ...(needsCode ? { nonce: code.trim() } : {}),
      });
      if (failed) {
        const outcome = passwordUpdateOutcome(failed);
        if (outcome.kind === "error") {
          // The server's code only (never the password), so a rejection can be explained later.
          console.warn("Password not saved:", failed.code ?? failed.status);
          // A Google account that already has a password: ask for it like an email account.
          if (failed.code === "current_password_required") setMode("change");
          return setError(outcome.keys);
        }
        const { error: sendFailed } = await supabase.auth.reauthenticate();
        if (sendFailed) return setError(["common.errorGeneric"]);
        setNeedsCode(true);
        return;
      }

      toast.success(t(mode === "set" ? "settings.passwordSaved" : "auth.passwordUpdated"));
      reset();
      setMode("change");
    } catch (err) {
      console.error(err);
      setError(["common.errorGeneric"]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card p-5 shadow-card">
      <h2 className="text-xl font-black">{t("settings.password")}</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {t(mode === "set" ? "settings.passwordSetHelp" : "settings.passwordChangeHelp")}
      </p>

      <form onSubmit={save} className="mt-4 space-y-4">
        {/* Lets password managers file the new password under the right account. */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />

        {mode === "change" ? (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-current`} className="font-semibold">
              {t("settings.currentPassword")}
            </Label>
            <Input
              id={`${id}-current`}
              type="password"
              autoComplete="current-password"
              value={current}
              disabled={busy || needsCode}
              onChange={(e) => setCurrent(e.target.value)}
              className={fieldClass}
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor={`${id}-next`} className="font-semibold">
            {t("auth.newPassword")}
          </Label>
          <Input
            id={`${id}-next`}
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            value={next}
            disabled={busy || needsCode}
            onChange={(e) => setNext(e.target.value)}
            className={fieldClass}
          />
          <p className="text-sm text-muted-foreground">{t("auth.passwordMin")}</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${id}-confirm`} className="font-semibold">
            {t("settings.confirmPassword")}
          </Label>
          <Input
            id={`${id}-confirm`}
            type="password"
            autoComplete="new-password"
            value={confirm}
            disabled={busy || needsCode}
            onChange={(e) => setConfirm(e.target.value)}
            className={fieldClass}
          />
        </div>

        {needsCode ? (
          <div className="space-y-1.5">
            <p role="status" className="rounded-xl bg-accent px-4 py-3 font-semibold">
              {t("settings.reauthHelp")}
            </p>
            <Label htmlFor={`${id}-code`} className="font-semibold">
              {t("settings.reauthCode")}
            </Label>
            <Input
              id={`${id}-code`}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              disabled={busy}
              onChange={(e) => setCode(e.target.value)}
              className={fieldClass}
            />
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-xl bg-destructive/10 px-4 py-3 font-semibold text-destructive"
          >
            {error.map((key) => t(key)).join(" ")}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" disabled={busy} className="h-12 flex-1 rounded-full text-base">
            {t(
              needsCode
                ? "settings.reauthBtn"
                : mode === "set"
                  ? "settings.passwordSetBtn"
                  : "settings.passwordChangeBtn",
            )}
          </Button>
          {needsCode ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                reset();
                setError(null);
              }}
              className="h-12 rounded-full text-base"
            >
              {t("common.cancel")}
            </Button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
