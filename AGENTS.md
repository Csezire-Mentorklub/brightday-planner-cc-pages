> [!IMPORTANT]
> This repository (`Csezire-Mentorklub/brightday-planner-cc`) is a standalone
> copy. It is **not** connected to the Lovable editor: commits pushed here never
> sync to Lovable, and changes made in Lovable never arrive here. Do not tell
> the user that a push updates Lovable or the published app. Avoid rewriting
> published git history (force pushing, or rebasing/amending/squashing pushed
> commits).

## Database and authentication

- **Database.** The app uses its own Supabase project; its address and keys
  are in `.env.local` (never read out or print the secret key). The schema is
  changed from this repository: add a new, numbered migration in
  `drizzle/migrations/` and never edit one that has already been applied.
- **Authentication.** Sign-in runs on the same Supabase project. Google sign-in
  calls `supabase.auth.signInWithOAuth` and returns to the app's origin, so it
  also works on a local dev server. The Google provider, the site URL, the
  allowed redirect URLs (Google return, password reset, email confirmation)
  and the auth emails are set in that project's Supabase dashboard, not in
  code.

## What still depends on Lovable

These pieces cannot be changed from this repository alone; ask the user to
change them in the Lovable editor.

- **Google Calendar.** Calendar connections go through Lovable's connector
  gateway (`src/integrations/lovable/appUserConnector.ts`,
  `src/lib/google-calendar.server.ts`).
- **Email.** The daily summary and the other app emails are sent through
  Lovable's email API (`@lovable.dev/email-js`).
- **Hosting and scheduled jobs.** The published app and the cron calls to
  `/api/public/jobs/*` run on Lovable; they do not pick up code from this
  repository.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated (for example `src/integrations/supabase/*`, `src/routeTree.gen.ts`).
- **AI gateway and connectors.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Secrets.** Do not put secret values in the repo. `.env.local` is ignored by
  git and stays that way; Lovable-side secrets are managed in Lovable.

## Running locally

Run the dev server with Bun on port 8080 (`bun run dev`). Under Bun the server
has no `navigator.language`, which breaks server rendering in
`src/i18n/index.ts`; preload a shim that sets it, or run Vite under Node.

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
- A migration that creates a table always includes, for that table: `GRANT` only to the roles that need it (only the operations and columns they use; `anon` gets nothing unless a page works signed out), `ALTER TABLE … ENABLE ROW LEVEL SECURITY`, and its policies. Why: migration 0007 revokes broad access, and a new table without these is either open to everyone or unusable.
- Every per-user table's `user_id` references `public.profiles(id) ON DELETE CASCADE`, and Google server functions call `requireExistingAccount` (`src/lib/account.server.ts`). Why: a sign-in token outlives its deleted account for a while, and nothing may be saved or connected for it.
- Addresses handed to an outside service as a return target come from `trustedAppOrigin` in `src/lib/app-origin.ts` (tests in `src/test/app-origin.test.ts`); a custom domain is added through the `APP_TRUSTED_ORIGINS` setting. Why: the request's own host is named by the caller.

