import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/i18n";
import {
  completeGoogleCalendarConnection,
  getGoogleCalendarEvents,
  getGoogleCalendarStatus,
  startGoogleCalendarConnect,
} from "@/lib/google-calendar.functions";

const CONNECTOR_ID = "google_calendar";

export function useGoogleStatus() {
  const fetchStatus = useServerFn(getGoogleCalendarStatus);
  return useQuery({
    queryKey: ["google", "status"],
    queryFn: () => fetchStatus(),
    staleTime: 60_000,
  });
}

/** The user's Google Calendar events between two moments (empty when not connected). */
export function useGoogleEvents(fromIso: string, toIso: string) {
  const fetchEvents = useServerFn(getGoogleCalendarEvents);
  return useQuery({
    queryKey: ["google", "events", fromIso, toIso],
    queryFn: () => fetchEvents({ data: { from: fromIso, to: toIso } }),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
}

class PopupClosed extends Error {}

function waitForOAuthCompletion(popup: Window) {
  return new Promise<string | null>((resolve, reject) => {
    let poll: number | undefined;
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (poll !== undefined) window.clearInterval(poll);
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; connectorId?: unknown; code?: unknown } | null;
      const type = data?.type;
      if (
        event.origin !== window.location.origin ||
        event.source !== popup ||
        data?.connectorId !== CONNECTOR_ID ||
        (type !== "appUserConnectorOAuthComplete" && type !== "appUserConnectorOAuthFailed")
      ) {
        return;
      }
      cleanup();
      if (type === "appUserConnectorOAuthComplete") {
        resolve(typeof data?.code === "string" ? data.code : null);
        return;
      }
      popup.close();
      reject(new Error("OAuth connection failed."));
    };
    window.addEventListener("message", onMessage);
    poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new PopupClosed());
    }, 500);
  });
}

/** Opens Google's consent window and stores the connection once the user agrees. */
export function useGoogleConnect() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const start = useServerFn(startGoogleCalendarConnect);
  const complete = useServerFn(completeGoogleCalendarConnection);
  const [pending, setPending] = useState(false);

  async function connect(reconnect: boolean) {
    // Open the window during the tap, before any waiting, or the browser blocks it.
    const popup = window.open("", "lovable-oauth", "width=600,height=720");
    if (!popup) {
      toast.error(t("settings.googlePopup"));
      return;
    }
    setPending(true);
    try {
      const { authorizationUrl } = await start();
      const completion = waitForOAuthCompletion(popup);
      popup.location.href = authorizationUrl;
      const code = await completion;
      if (code) await complete({ data: { code } });
      await queryClient.invalidateQueries({ queryKey: ["google"] });
      toast.success(
        t(reconnect ? "settings.googleReconnectedToast" : "settings.googleConnectedToast"),
      );
    } catch (error) {
      popup.close();
      if (!(error instanceof PopupClosed)) {
        console.error(error);
        toast.error(t("settings.googleFailed"));
      }
    } finally {
      setPending(false);
    }
  }

  return { connect, pending };
}
