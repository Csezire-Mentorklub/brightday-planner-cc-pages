import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, CircleCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGoogleConnect, useGoogleStatus } from "@/hooks/use-google-calendar";
import { useI18n } from "@/i18n";
import { disconnectGoogleCalendar } from "@/lib/google-calendar.functions";

export function GoogleCalendarSettings() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const status = useGoogleStatus();
  const { connect, pending } = useGoogleConnect();
  const disconnectFn = useServerFn(disconnectGoogleCalendar);
  const disconnect = useMutation({
    mutationFn: () => disconnectFn(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["google"] });
      toast.success(t("settings.googleDisconnectedToast"));
    },
    onError: (error) => {
      console.error(error);
      toast.error(t("common.errorGeneric"));
    },
  });

  const state = status.data?.state;
  const linked = state === "connected" || state === "reconnect" || state === "error";

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card p-5 shadow-card">
      <h2 className="text-xl font-black">{t("settings.google")}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{t("settings.googleHelp")}</p>

      {status.isPending ? (
        <Skeleton className="mt-4 h-12 rounded-full" />
      ) : status.isError ? (
        <p role="alert" className="mt-4 text-sm font-semibold text-destructive">
          {t("settings.googleUnavailable")}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {state === "connected" ? (
            <p className="flex items-center gap-2 font-bold text-success">
              <CircleCheck className="size-5" />
              {t("settings.googleConnected")}
            </p>
          ) : null}
          {state === "reconnect" ? (
            <p className="text-sm font-semibold text-destructive">{t("cal.googleReconnect")}</p>
          ) : null}
          {state === "error" ? (
            <p className="text-sm font-semibold text-destructive">
              {t("settings.googleUnavailable")}
            </p>
          ) : null}

          {state === "disconnected" || state === "reconnect" ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => void connect(state === "reconnect")}
              className="h-12 w-full rounded-full text-base"
            >
              <CalendarDays />
              {t(state === "reconnect" ? "settings.googleReconnect" : "settings.googleConnect")}
            </Button>
          ) : null}
          {linked ? (
            <Button
              variant="outline"
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate()}
              className="h-12 w-full rounded-full text-base"
            >
              {t("settings.googleDisconnect")}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
