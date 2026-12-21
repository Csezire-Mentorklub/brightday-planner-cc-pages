import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Settings } from "lucide-react";

import { LogoMark } from "@/components/todo/Logo";
import { hasStoredLang, setLang, useI18n } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";
import { profileQuery } from "@/lib/todo-data";

// Everything under this folder needs a signed-in user. The session lives in the
// browser, so this part of the app is not rendered on the server.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { userEmail: data.user.email ?? "" };
  },
  component: AppLayout,
});

function AppLayout() {
  const { t } = useI18n();
  const { data: profile } = useQuery(profileQuery);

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
            className="flex items-center gap-2 rounded-xl font-display text-2xl font-semibold"
          >
            <LogoMark />
            {t("app.name")}
          </Link>
          <Link
            to="/settings"
            aria-label={t("common.settings")}
            className="flex size-12 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Settings className="size-6" />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-5 pb-28">
        <Outlet />
      </main>
    </div>
  );
}
