import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Google calls this address when a connected user's primary calendar changed. The
// message has no content: it only names the channel. The caller is verified by the
// channel ID, its secret token and the resource ID before anything happens.
const headers = z.object({
  channelId: z.uuid(),
  token: z.string().min(1).max(256),
  resourceId: z.string().min(1).max(256),
  state: z.string().min(1).max(32),
});

export const Route = createFileRoute("/api/public/google-calendar/push")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = headers.safeParse({
          channelId: request.headers.get("x-goog-channel-id"),
          token: request.headers.get("x-goog-channel-token"),
          resourceId: request.headers.get("x-goog-resource-id"),
          state: request.headers.get("x-goog-resource-state"),
        });
        if (!parsed.success) return new Response(null, { status: 400 });
        const { handleGooglePush } = await import("@/lib/google-calendar.server");
        return new Response(null, { status: await handleGooglePush(parsed.data) });
      },
    },
  },
});
