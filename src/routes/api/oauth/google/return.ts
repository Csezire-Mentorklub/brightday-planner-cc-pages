// Landing page of the Google consent window. Plain HTML with no sign-in: it only
// hands the one-time code back to the window that opened it, which finishes the
// connection as the signed-in user.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/oauth/google/return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const connectorId = url.searchParams.get("connector_id") ?? "";
        const code = url.searchParams.get("code") ?? "";
        const success = url.searchParams.get("success") === "true";
        const offlineAccessAllowed = url.searchParams.get("offline_access_allowed");
        const error = url.searchParams.get("error");

        const result =
          success && offlineAccessAllowed === "false"
            ? { success: true, connectorId, code: null }
            : success && code
              ? { success: true, connectorId, code }
              : {
                  success: false,
                  connectorId,
                  error: error ?? (success ? "Missing code" : "OAuth failed"),
                };

        const escapeHtml = (str: string) =>
          str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");

        // Prevent a </script> breakout from the inline JSON.
        const safeJson = JSON.stringify(result).replace(/<\//g, "<\\/");

        const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Google Calendar</title></head>
<body>
  <p>${result.success ? "✓" : "Failed: " + escapeHtml(("error" in result ? result.error : null) ?? "Unknown error")}</p>
  <script>
    const result = ${safeJson};
    const type = result.success ? "appUserConnectorOAuthComplete" : "appUserConnectorOAuthFailed";
    const message = { type, connectorId: result.connectorId, code: result.code ?? null };
    if (window.opener && window.opener !== window) {
      window.opener.postMessage(message, window.location.origin);
    }
    window.close();
  </script>
</body>
</html>`;

        return new Response(html, {
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
