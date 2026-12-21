import { Plus } from "lucide-react";

import { useI18n } from "@/i18n";

export function Fab({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("task.add")}
      className="fixed right-5 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-40 flex size-16 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-fab transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-hidden active:scale-95 sm:right-8 sm:bottom-8"
    >
      <Plus className="size-8" strokeWidth={2.75} />
    </button>
  );
}
