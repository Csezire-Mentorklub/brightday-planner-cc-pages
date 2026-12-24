import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { ArrowDownWideNarrow, GraduationCap, Palette } from "lucide-react";

import { LogoMark } from "@/components/todo/Logo";
import { useI18n } from "@/i18n";
import { supabase } from "@/integrations/supabase/client";

const description =
  "Make colorful lists, add tasks in seconds, and let Teendők sort them by importance and deadline. Free, in Hungarian and English.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Teendők — a colorful to-do list that sorts itself" },
      { name: "description", content: description },
      { property: "og:title", content: "Teendők — a colorful to-do list that sorts itself" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const { t } = useI18n();
  const navigate = useNavigate();

  // Signed-in visitors go straight to their lists. A password reset link that lands
  // here (when the reset page is not an allowed return address) signs the visitor in
  // for recovery: send them on to choose a new password instead. The root layout also
  // does this on the recovery event, in case the address was already cleared.
  useEffect(() => {
    const recovering = window.location.hash.includes("type=recovery");
    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return;
      void navigate({ to: recovering ? "/reset-password" : "/lists", replace: true });
    });
  }, [navigate]);

  const features = [
    { icon: Palette, color: "lc-pink", title: t("landing.f1Title"), text: t("landing.f1Text") },
    {
      icon: ArrowDownWideNarrow,
      color: "lc-blue",
      title: t("landing.f2Title"),
      text: t("landing.f2Text"),
    },
    {
      icon: GraduationCap,
      color: "lc-green",
      title: t("landing.f3Title"),
      text: t("landing.f3Text"),
    },
  ];

  return (
    <div className="min-h-dvh bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <span className="flex items-center gap-2 font-display text-2xl font-black">
          <LogoMark />
          {t("app.name")}
        </span>
        <Link
          to="/auth"
          className="inline-flex h-11 items-center rounded-full px-4 font-bold text-primary hover:bg-accent"
        >
          {t("landing.signIn")}
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16">
        <section className="pt-8 pb-10 sm:pt-16 sm:text-center">
          <h1 className="text-4xl leading-tight font-black text-balance sm:text-6xl">
            {t("landing.title")}
          </h1>
          <p className="mt-4 text-lg text-muted-foreground sm:mx-auto sm:max-w-xl sm:text-xl">
            {t("landing.subtitle")}
          </p>
          <Link
            to="/auth"
            search={{ mode: "signup" }}
            className="mt-7 inline-flex h-14 w-full items-center justify-center rounded-full bg-primary px-8 text-lg font-bold text-primary-foreground shadow-fab transition-transform hover:scale-[1.02] sm:w-auto"
          >
            {t("landing.cta")}
          </Link>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          {features.map(({ icon: Icon, color, title, text }) => (
            <article
              key={title}
              className={`${color} rounded-3xl border border-(color:--lc)/25 bg-(--lc-soft) p-6`}
            >
              <div className="flex size-12 items-center justify-center rounded-2xl bg-(--lc) text-(color:--lc-on)">
                <Icon className="size-6" />
              </div>
              <h2 className="mt-4 text-xl font-black">{title}</h2>
              <p className="mt-1 text-foreground/80">{text}</p>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
