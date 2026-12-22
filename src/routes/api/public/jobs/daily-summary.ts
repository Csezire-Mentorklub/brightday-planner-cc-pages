import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Where the email's button leads when the server is not told its own address.
const PUBLISHED_URL = "https://project--a5a6d024-2676-42ee-a3fb-b7745de88267.lovable.app";

function appUrl(request: Request): string {
  const configured = process.env["LOVABLE_SITE_URL"];
  if (configured?.startsWith("https://")) return configured.replace(/\/+$/, "");
  const url = new URL(request.url);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  return url.protocol === "https:" && !local ? url.origin : PUBLISHED_URL;
}

// Called every hour by the scheduler: sends the daily summary to everyone whose
// chosen hour has come in their own time zone.
export const Route = createFileRoute("/api/public/jobs/daily-summary")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const { runDailySummaries } = await import("@/lib/daily-summary.server");
        const result = await runDailySummaries(new Date(), appUrl(request));
        return Response.json({ success: true, ...result });
      },
    },
  },
});
