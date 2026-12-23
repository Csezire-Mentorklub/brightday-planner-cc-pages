import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Called once a day by the scheduler: renews the Google Calendar push channels that
// expire soon, and creates the ones that are missing.
export const Route = createFileRoute("/api/public/jobs/google-calendar-channels")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const { pushAddress, renewGoogleChannels } = await import("@/lib/google-calendar.server");
        const result = await renewGoogleChannels(pushAddress(request));
        return Response.json({ success: true, ...result });
      },
    },
  },
});
