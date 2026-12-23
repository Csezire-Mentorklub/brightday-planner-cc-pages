import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Bell, CalendarDays, Settings } from "lucide-react";

import { LogoMark } from "@/components/todo/Logo";
import { hasStoredLang, setLang, useI18n } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";
import { buildConflictNotices, buildNotices, countUnread } from "@/lib/notifications";
import { startOfDay } from "@/lib/planner";
import { clockOf } from "@/lib/recurrence";
import { rollMissed } from "@/lib/recurrence-sync";
import {
  openTasksQuery,
  profileQuery,
  upcomingBlocksQuery,
  updateProfile,
} from "@/lib/todo-data";

// Everything under this folder needs a signed-in user. The session lives in the
// browser, so this part of the app is not rendered on the server.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { userEmail: data.user.email ?? "", userId: data.user.id };
  },
  component: AppLayout,
});

/** The bell in the header, with a badge counting unread notifications. */
function NotificationBell() {
  const { t } = useI18n();
  const { data: profile } = useQuery(profileQuery);
  const { data: openTasks } = useQuery(openTasksQuery);
  // Deadlines pass while the page stays open: look again every minute.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const { data: blocks } = useQuery(
    upcomingBlocksQuery(startOfDay(now.getTime()).toISOString()),
  );

  const unread =
    profile && openTasks
      ? countUnread(
          [...buildNotices(openTasks, now), ...buildConflictNotices(blocks ?? [], now)],
          profile.notifications_seen_at,
        )
      : 0;

  return (
    <Link
      to="/notifications"
      aria-label={unread > 0 ? t("notif.bellUnread", { count: unread }) : t("notif.bell")}
      className="relative flex size-12 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <Bell className="size-6" />
      {unread > 0 ? (
        <span
          aria-hidden
          className="absolute top-1 right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-bold text-destructive-foreground"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}

function AppLayout() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { data: profile } = useQuery(profileQuery);
  const { userId } = Route.useRouteContext();

  // A conflict flag set in the background (after a Google notification) shows up right
  // away: our own data tells the page that a planned block changed.
  useEffect(() => {
    let timer: number | undefined;
    const channel = supabase
      .channel(`blocks-${userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "time_blocks", filter: `user_id=eq.${userId}` },
        () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            void queryClient.invalidateQueries({ queryKey: ["todo", "blocks"] });
          }, 400);
        },
      )
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);

  // Repeating tasks set to "skip to the next one": move past missed occurrences.
  useEffect(() => {
    function sync() {
      rollMissed(supabase, clockOf())
        .then((moved) => {
          if (moved > 0) void queryClient.invalidateQueries({ queryKey: ["todo"] });
        })
        .catch((error: unknown) => console.error(error));
    }
    function onVisible() {
      if (document.visibilityState === "visible") sync();
    }
    sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [queryClient]);

  // Remember the device's time zone for the daily email until the user picks one.
  const needsTimeZone = profile ? profile.time_zone === null : false;
  useEffect(() => {
    if (!needsTimeZone) return;
    updateProfile({ time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone })
      .then(() => queryClient.invalidateQueries({ queryKey: profileQuery.queryKey }))
      .catch((error: unknown) => console.error(error));
  }, [needsTimeZone, queryClient]);

  // On a new device, start in the language saved with the account.
  useEffect(() => {
    if (!hasStoredLang() && (profile?.language === "hu" || profile?.language === "en")) {
      setLang(profile.language);
    }
  }, [profile?.language]);

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Link
            to="/lists"
            className="flex items-center gap-2 rounded-xl font-display text-2xl font-black"
          >
            <LogoMark />
            {t("app.name")}
          </Link>
          <div className="flex items-center">
            <Link
              to="/calendar"
              aria-label={t("nav.calendar")}
              className="flex size-12 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <CalendarDays className="size-6" />
            </Link>
            <NotificationBell />
            <Link
              to="/settings"
              aria-label={t("common.settings")}
              className="flex size-12 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Settings className="size-6" />
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-5 pb-28">
        <Outlet />
      </main>
    </div>
  );
}
