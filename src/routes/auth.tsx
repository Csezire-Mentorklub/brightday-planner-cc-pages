import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";

import { GoogleButton } from "@/components/todo/GoogleButton";
import { LogoMark } from "@/components/todo/Logo";
import { fieldClass } from "@/components/todo/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n, type TranslationKey } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";
import { MIN_PASSWORD_LENGTH, newPasswordRefusal, weakPasswordKeys } from "@/lib/password";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup" | "forgot";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { mode?: "signup" } =>
    s["mode"] === "signup" ? { mode: "signup" } : {},
  head: () => ({
    meta: [
      { title: "Sign in — Teendők" },
      {
        name: "description",
        content: "Sign in or create a free Teendők account with email or Google.",
      },
      { property: "og:title", content: "Sign in — Teendők" },
      {
        property: "og:description",
        content: "Sign in or create a free Teendők account with email or Google.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function errorKey(message: string): TranslationKey {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "auth.errInvalid";
  if (m.includes("not confirmed")) return "auth.errNotConfirmed";
  if (m.includes("already registered") || m.includes("already exists")) return "auth.errExists";
  if (m.includes("password")) return "auth.errWeak";
  return "common.errorGeneric";
}

function AuthPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [mode, setMode] = useState<Mode>(search.mode ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<"confirm" | "reset" | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/lists", replace: true });
    });
  }, [navigate]);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) return setError(t(errorKey(err.message)));
        await navigate({ to: "/lists", replace: true });
      } else if (mode === "signup") {
        const refusal = await newPasswordRefusal(password);
        if (refusal) return setError(t(refusal));
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (err) {
          // The server names why it refused the password; say exactly that.
          if (err.code === "weak_password") {
            const reasons = "reasons" in err ? err.reasons : undefined;
            return setError(
              weakPasswordKeys(reasons)
                .map((key) => t(key))
                .join(" "),
            );
          }
          return setError(t(errorKey(err.message)));
        }
        if (data.session) await navigate({ to: "/lists", replace: true });
        else setNotice("confirm");
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (err) return setError(t("common.errorGeneric"));
        setNotice("reset");
      }
    } catch (err) {
      console.error(err);
      setError(t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setError(null);
    setBusy(true);
    try {
      // Supabase sends the browser to Google and back to the app's origin; the
      // landing page picks up the session from the returned address.
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (error) return setError(t("auth.errGoogle"));
    } catch (err) {
      console.error(err);
      setError(t("auth.errGoogle"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-5 py-8 sm:justify-center">
      <Link to="/" className="flex items-center gap-2 font-display text-2xl font-black">
        <LogoMark />
        {t("app.name")}
      </Link>

      <main className="mt-6 w-full max-w-md rounded-3xl border border-border bg-card p-5 shadow-card sm:p-7">
        {notice === "confirm" ? (
          <div className="py-4 text-center">
            <div className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-accent text-primary">
              <MailCheck className="size-8" />
            </div>
            <h1 className="mt-4 text-2xl font-black">{t("auth.checkEmailTitle")}</h1>
            <p className="mt-2 text-muted-foreground">{t("auth.checkEmail", { email })}</p>
            <Button
              variant="outline"
              className="mt-6 h-12 w-full rounded-full text-base"
              onClick={() => switchMode("signin")}
            >
              {t("auth.backToSignIn")}
            </Button>
          </div>
        ) : (
          <>
            {mode === "forgot" ? (
              <div>
                <h1 className="text-2xl font-black">{t("auth.resetTitle")}</h1>
                <p className="mt-1 text-muted-foreground">{t("auth.resetHelp")}</p>
              </div>
            ) : (
              <>
                <h1 className="sr-only">{t("auth.welcome")}</h1>
                <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
                  {(["signin", "signup"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => switchMode(m)}
                      className={cn(
                        "h-11 cursor-pointer rounded-full font-bold text-muted-foreground transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                        mode === m && "bg-card text-foreground shadow-sm",
                      )}
                    >
                      {t(m === "signin" ? "auth.signInTab" : "auth.signUpTab")}
                    </button>
                  ))}
                </div>
                <div className="mt-5">
                  <GoogleButton onClick={google} disabled={busy} />
                </div>
                <div className="my-5 flex items-center gap-3 text-sm text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  {t("auth.or")}
                  <span className="h-px flex-1 bg-border" />
                </div>
              </>
            )}

            <form onSubmit={submit} className={cn("space-y-4", mode === "forgot" && "mt-5")}>
              <div className="space-y-1.5">
                <Label htmlFor="email" className="font-semibold">
                  {t("auth.email")}
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={fieldClass}
                />
              </div>
              {mode !== "forgot" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="password" className="font-semibold">
                    {t("auth.password")}
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    required
                    minLength={mode === "signup" ? MIN_PASSWORD_LENGTH : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={fieldClass}
                  />
                  {mode === "signup" ? (
                    <p className="text-sm text-muted-foreground">{t("auth.passwordMin")}</p>
                  ) : null}
                </div>
              ) : null}

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl bg-destructive/10 px-4 py-3 font-semibold text-destructive"
                >
                  {error}
                </p>
              ) : null}
              {notice === "reset" ? (
                <p role="status" className="rounded-xl bg-accent px-4 py-3 font-semibold">
                  {t("auth.resetSent")}
                </p>
              ) : null}

              <Button type="submit" disabled={busy} className="h-12 w-full rounded-full text-base">
                {t(
                  mode === "signin"
                    ? "auth.signInBtn"
                    : mode === "signup"
                      ? "auth.signUpBtn"
                      : "auth.sendReset",
                )}
              </Button>
            </form>

            <div className="mt-3 text-center">
              {mode === "signin" ? (
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="min-h-11 cursor-pointer rounded-lg px-2 font-semibold text-primary hover:underline"
                >
                  {t("auth.forgot")}
                </button>
              ) : mode === "forgot" ? (
                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className="min-h-11 cursor-pointer rounded-lg px-2 font-semibold text-primary hover:underline"
                >
                  {t("auth.backToSignIn")}
                </button>
              ) : null}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
