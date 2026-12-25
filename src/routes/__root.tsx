import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect } from "react";

import { Toaster } from "@/components/ui/sonner";
import { useI18n } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";
import { shouldClearCache } from "@/lib/session-cache";

function NotFoundComponent() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-black text-foreground">{t("common.notFoundTitle")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("common.notFoundText")}</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex h-12 items-center justify-center rounded-full bg-primary px-6 font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("common.goHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-black tracking-tight text-foreground">
          {t("common.loadErrorTitle")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("common.loadErrorText")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full bg-primary px-6 font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("common.retry")}
          </button>
          <a
            href={import.meta.env.BASE_URL}
            className="inline-flex h-12 items-center justify-center rounded-full border border-input bg-background px-6 font-semibold text-foreground transition-colors hover:bg-accent"
          >
            {t("common.goHome")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // charset, viewport, icon and fonts are in index.html. Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { title: "Teendők" },
      {
        name: "description",
        content: "A colorful to-do list that sorts your tasks by importance and deadline.",
      },
      { property: "og:title", content: "Teendők" },
      {
        property: "og:description",
        content: "A colorful to-do list that sorts your tasks by importance and deadline.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  // The one place that reacts to signing in or out; the sign-in gate does the redirecting.
  // This listener starts before the database client reads a link's sign-in details, so it
  // also hears the password recovery event.
  useEffect(() => {
    let currentUserId: string | null = null;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user.id ?? null;
      // The sign-out button clears the cache itself; an expired session, a sign-out in
      // another tab or a different person signing in must not leave the last one's data.
      if (shouldClearCache(event, currentUserId, nextUserId)) queryClient.clear();
      currentUserId = nextUserId;
      // A password reset link signs the visitor in for recovery, wherever it lands.
      if (event === "PASSWORD_RECOVERY" && router.state.location.pathname !== "/reset-password") {
        void router.navigate({ to: "/reset-password", replace: true });
        return;
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <HeadContent />
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster position="top-center" />
    </QueryClientProvider>
  );
}
