import type { ReactNode } from "react";
import { CloudOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n";

export function LoadingCards({ count = 4 }: { count?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-label={t("common.loading")} className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-24 rounded-3xl" />
      ))}
    </div>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="mx-auto max-w-sm py-16 text-center">
      <div className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-destructive/10 text-destructive">
        <CloudOff className="size-8" />
      </div>
      <h2 className="mt-4 text-xl font-semibold">{t("common.loadErrorTitle")}</h2>
      <p className="mt-1 text-muted-foreground">{t("common.loadErrorText")}</p>
      <Button className="mt-5 h-12 rounded-full px-6 text-base" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-sm rounded-3xl border-2 border-dashed border-(color:--lc)/40 bg-(--lc-soft) px-6 py-10 text-center">
      <div className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-(--lc) text-(color:--lc-on)">
        {icon}
      </div>
      <h2 className="mt-4 text-xl font-semibold">{title}</h2>
      <p className="mt-1 text-muted-foreground">{text}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
