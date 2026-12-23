<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- All user-facing text lives in `src/i18n/en.ts` and `src/i18n/hu.ts`; components read it with `useI18n()`. Why: the UI must stay fully bilingual.
- Signed-in pages live under `src/routes/_authenticated/` and read/write through the browser database client with row-level security; server code is only used for account deletion, the scheduled daily email, and per-user Google Calendar connections. Why: per-user isolation is enforced in the database, not in app code.
- Task ordering, overdue, countdown and duration rules live in `src/lib/ranking.ts` with tests in `src/test/ranking.test.ts`. Why: one tested source for the sorting rules.
- A list's color reaches its children through the `lc-<color>` wrapper class and the `--lc*` CSS variables in `src/styles.css`. Why: tasks inherit their list's color without per-component color code.
- Repeat rules live in `src/lib/recurrence.ts` (tests in `src/test/recurrence.test.ts`); closing an occurrence (completed, skipped, missed) always goes through the `advance_recurring_task` database function. Why: one atomic step shared by the browser and the scheduled job.
- The notification center is computed from open tasks in `src/lib/notifications.ts`; "read" is one timestamp on the profile, with no notifications table. Why: notices can never drift from the tasks.
- The daily email is sent by the hourly scheduled route `/api/public/jobs/daily-summary` (logic in `src/lib/daily-summary.server.ts`), which picks users by their own hour and time zone. Why: one schedule serves every time zone.
- Whether a summary is due is decided by `summaryDue` in `src/lib/recurrence.ts` (tests in `src/test/daily-summary.test.ts`), and a profiles trigger converts the last-sent day when the time zone changes. Why: one summary per day survives time zone changes.

- Calendar planning rules live in `src/lib/planner.ts` with tests in `src/test/planner.test.ts`; planned blocks use the browser client with RLS, while Google calls use authenticated server functions and encrypted per-user connection storage. Why: approvals persist only private task time, and provider credentials never reach the browser.
- Google events are read only in `src/lib/google-calendar.server.ts` (pure rules in `src/lib/google-events.ts`, tests in `src/test/google-events.test.ts`) and live in memory only; the database holds just the push channel (`google_calendar_channels`, server only) and `time_blocks.google_conflict_at`. Why: no Google event data may be stored or logged.
- Google is never polled: the client query has no interval or focus refetch, changes arrive at `/api/public/google-calendar/push`, and the daily route `/api/public/jobs/google-calendar-channels` renews channels. Why: calls happen only on the user's actions and on push notifications.
- Every per-user table's `user_id` references `public.profiles(id) ON DELETE CASCADE`, and Google server functions call `requireExistingAccount` (`src/lib/account.server.ts`). Why: a sign-in token outlives its deleted account for a while, and nothing may be saved or connected for it.
- Addresses handed to an outside service as a return target come from `trustedAppOrigin` in `src/lib/app-origin.ts` (tests in `src/test/app-origin.test.ts`); a custom domain is added through the `APP_TRUSTED_ORIGINS` setting. Why: the request's own host is named by the caller.

