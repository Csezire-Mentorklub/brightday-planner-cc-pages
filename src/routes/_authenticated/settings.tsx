import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Check, LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AvailabilitySettings } from "@/components/calendar/AvailabilitySettings";
import { ConfirmDialog } from "@/components/todo/ConfirmDialog";
import { PasswordSettings } from "@/components/todo/PasswordSettings";
import { fieldClass } from "@/components/todo/fields";
import { Button } from "@/components/ui/button";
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
import { useI18n, type Lang } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";
import { profileQuery, saveLanguage, updateProfile } from "@/lib/todo-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Teendők" },
      { name: "description", content: "Change the language, reminders or your Teendők account." },
      { property: "og:title", content: "Settings — Teendők" },
      {
        property: "og:description",
        content: "Change the language, reminders or your Teendők account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function timeZones(current: string): string[] {
  const all = "supportedValuesOf" in Intl ? Intl.supportedValuesOf("timeZone") : [];
  return all.includes(current) ? all : [current, ...all];
}

function ReminderSettings() {
  const { t, formatHour } = useI18n();
  const { data: profile } = useQuery(profileQuery);
  const save = useTodoMutation(updateProfile);
  if (!profile) return null;

  const zone = profile.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card p-5 shadow-card">
      <h2 className="text-xl font-black">{t("settings.reminders")}</h2>

      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div>
          <Label htmlFor="digest-enabled" className="text-base font-semibold">
            {t("settings.digest")}
          </Label>
          <p className="text-sm text-muted-foreground">{t("settings.digestHelp")}</p>
        </div>
        <Switch
          id="digest-enabled"
          checked={profile.digest_enabled}
          disabled={save.isPending}
          onCheckedChange={(digest_enabled) => save.mutate({ digest_enabled })}
        />
      </div>

      {profile.digest_enabled ? (
        <div className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="digest-hour" className="font-semibold">
              {t("settings.digestTime")}
            </Label>
            <Select
              value={String(profile.digest_hour)}
              onValueChange={(value) => save.mutate({ digest_hour: Number(value) })}
            >
              <SelectTrigger id="digest-hour" className={fieldClass}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72 rounded-xl">
                {HOURS.map((hour) => (
                  <SelectItem
                    key={hour}
                    value={String(hour)}
                    className="min-h-11 rounded-lg text-base"
                  >
                    {formatHour(hour)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">{t("settings.digestTimeHelp")}</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="digest-zone" className="font-semibold">
              {t("settings.timeZone")}
            </Label>
            <Select value={zone} onValueChange={(time_zone) => save.mutate({ time_zone })}>
              <SelectTrigger id="digest-zone" className={fieldClass}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72 rounded-xl">
                {timeZones(zone).map((name) => (
                  <SelectItem key={name} value={name} className="min-h-11 rounded-lg text-base">
                    {name.replaceAll("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <p className="text-sm text-muted-foreground">{t("settings.digestResubscribe")}</p>
        </div>
      ) : null}
    </section>
  );
}

function SettingsPage() {
  const { t, lang, setLang } = useI18n();
  const { userEmail } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  function chooseLanguage(next: Lang) {
    setLang(next);
    saveLanguage(next).catch((error: unknown) => console.error(error));
  }

  async function clearSession() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
  }

  async function signOut() {
    setBusy(true);
    try {
      await clearSession();
      await navigate({ to: "/auth", replace: true });
    } finally {
      setBusy(false);
    }
  }

  async function removeMyAccount() {
    setBusy(true);
    try {
      // The Edge Function deletes the account with the admin key, which never reaches the
      // browser; the data goes with it (every user table cascades from profiles).
      const { error } = await supabase.functions.invoke("delete-account", { method: "POST" });
      if (error) throw error;
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut({ scope: "local" });
      toast.success(t("settings.deleted"));
      await navigate({ to: "/", replace: true });
    } catch (error) {
      console.error(error);
      toast.error(t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  const languages: { id: Lang; label: string }[] = [
    { id: "hu", label: t("settings.hungarian") },
    { id: "en", label: t("settings.english") },
  ];

  return (
    <div className="mx-auto max-w-xl">
      <Link
        to="/lists"
        className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-3 font-bold text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <ArrowLeft className="size-5" />
        {t("lists.title")}
      </Link>
      <h1 className="mt-2 text-3xl font-black">{t("settings.title")}</h1>

      <section className="mt-5 rounded-3xl border border-border bg-card p-5 shadow-card">
        <h2 className="text-xl font-black">{t("settings.language")}</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {languages.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={lang === id}
              onClick={() => chooseLanguage(id)}
              className={cn(
                "flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-border text-lg font-bold transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                lang === id && "border-primary bg-accent text-primary",
              )}
            >
              {lang === id ? <Check className="size-5" strokeWidth={3} /> : null}
              {label}
            </button>
          ))}
        </div>
      </section>

      <ReminderSettings />
      <AvailabilitySettings />
      <PasswordSettings email={userEmail} />

      <section className="mt-4 rounded-3xl border border-border bg-card p-5 shadow-card">
        <h2 className="text-xl font-black">{t("settings.account")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("settings.signedInAs")}</p>
        <p className="font-bold break-all">{userEmail}</p>
        <Button
          variant="outline"
          disabled={busy}
          onClick={signOut}
          className="mt-4 h-12 w-full rounded-full text-base"
        >
          <LogOut />
          {t("settings.signOut")}
        </Button>

        <div className="mt-6 border-t border-border pt-5">
          <p className="text-sm text-muted-foreground">{t("settings.deleteHelp")}</p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setConfirming(true)}
            className="mt-3 h-12 w-full rounded-full border-destructive/40 text-base text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 />
            {t("settings.deleteAccount")}
          </Button>
        </div>
      </section>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("settings.deleteTitle")}
        text={t("settings.deleteText")}
        confirmLabel={t("settings.deleteConfirm")}
        onConfirm={removeMyAccount}
      />
    </div>
  );
}
