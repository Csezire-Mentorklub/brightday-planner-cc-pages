> [!IMPORTANT]
> This repository (`Csezire-Mentorklub/brightday-planner-cc-pages`) is the GitHub Pages
> variant of BrightDay Planner. It is **not** connected to the Lovable editor, and nothing
> here depends on Lovable. Avoid rewriting published git history (force pushing, or
> rebasing/amending/squashing pushed commits).

> [!WARNING]
> The Supabase project (`ggsibgcxpahrumoaietp`) is **shared** with the other variants
> (`-cc`, `-cc-vercel`, `-cc-railway`, …). Schema, scheduling and auth settings changed
> there change them for every variant: change them only with the user's approval and a
> new numbered migration. The Vercel variant still uses the Google Calendar tables
> (`app_user_connections`, `google_calendar_channels`, `time_blocks.google_conflict_at`):
> do not drop them.

## How the app runs

- **Page:** a static single-page app (TanStack Router with file-based routes, React,
  Tailwind), built by Vite (`vite.config.ts`, `index.html`, `src/main.tsx`) and published
  on GitHub Pages at `https://csezire-mentorklub.github.io/brightday-planner-cc-pages/` by
  `.github/workflows/pages.yml`. There is no server rendering and no app server.
- **Base path:** the build lives under `/brightday-planner-cc-pages/` (Vite `base`, router
  `basepath` from `import.meta.env.BASE_URL`). Links to the app's own address that leave
  the page (sign-in returns, password reset, email confirmation) are built with `appUrl`
  in `src/lib/app-url.ts`, never from `window.location.origin` alone. `BASE_PATH=/` builds
  for a custom domain.
- **Deep links:** `bun run build` copies `dist/index.html` to `dist/404.html`, so Pages
  starts the app on any path.
- **Database and sign-in:** the browser client (`src/integrations/supabase/client.ts`)
  with only the public `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (in
  `.env.local` locally, repository variables in GitHub). Google sign-in uses
  `supabase.auth.signInWithOAuth`; the site URL, redirect URLs and auth emails are set in
  the Supabase dashboard.
- **Server code** lives only in `supabase/functions-src/` and runs as Supabase Edge
  Functions: `delete-account` (account deletion), `daily-summary` (the daily email) and
  `unsubscribe`. `bun run build:functions` bundles each into
  `supabase/functions/<name>/index.js` (ignored by git) with esbuild; settings are in
  `supabase/config.toml`. Handlers take the environment as a parameter and are tested in
  `src/test/` without Deno.
- **Secrets** are Edge Function secrets (`RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`,
  `UNSUBSCRIBE_SECRET`, `SITE_URL`) and Supabase Vault entries for the scheduler; never in
  the repo, never in browser code. `.env.local` stays ignored; never print its values.
- **Email** goes only through Resend (`supabase/functions-src/lib/send-email.ts`).
- **Scheduling:** `pg_cron` in the shared database (`drizzle/migrations/0012_…`) calls
  `daily-summary` at minute 30 of every hour. The Vercel variant's job (`0011_…`) runs at
  minute 0; both may send, and `summaryDue` with `profiles.digest_last_sent` makes sure a
  user gets one summary a day. Never add a schedule that runs at the same minute as another.
- **Security rules:** Pages sends no custom headers, so the Content-Security-Policy and the
  referrer rule go into `index.html` as `<meta>` tags at build time (`src/lib/security-headers.ts`,
  tests in `src/test/security-headers.test.ts`). The build has no inline scripts; keep
  `script-src 'self'`.
- **Google Calendar** is not part of this variant.

## Running locally

Bun on port 8080: `bun run dev`, `bun run test`, `bun run build`. The P: drive is exFAT;
the static build works there.

## Project rules

- All user-facing text lives in `src/i18n/en.ts` and `src/i18n/hu.ts`; components read it with `useI18n()`. Why: the UI must stay fully bilingual.
- Signed-in pages live under `src/routes/_authenticated/` and read/write through the browser database client with row-level security; Edge Functions are used only for account deletion, the scheduled daily email and unsubscribing. Why: per-user isolation is enforced in the database, not in app code.
- Task ordering, overdue, countdown and duration rules live in `src/lib/ranking.ts` with tests in `src/test/ranking.test.ts`. Why: one tested source for the sorting rules.
- A list's color reaches its children through the `lc-<color>` wrapper class and the `--lc*` CSS variables in `src/styles.css`. Why: tasks inherit their list's color without per-component color code.
- Repeat rules live in `src/lib/recurrence.ts` (tests in `src/test/recurrence.test.ts`); closing an occurrence (completed, skipped, missed) always goes through the `advance_recurring_task` database function. Why: one atomic step shared by the browser and the scheduled job.
- The notification center is computed from open tasks in `src/lib/notifications.ts`; "read" is one timestamp on the profile, with no notifications table. Why: notices can never drift from the tasks.
- The daily email is sent by the hourly `daily-summary` Edge Function (logic in `supabase/functions-src/lib/daily-summary.ts`), which picks users by their own hour and time zone. Why: one schedule serves every time zone.
- Whether a summary is due is decided by `summaryDue` in `src/lib/recurrence.ts` (tests in `src/test/daily-summary.test.ts`), and a profiles trigger converts the last-sent day when the time zone changes. Why: one summary per day survives time zone changes, and several senders never double up.
- Code shared by the page and the Edge Functions (recurrence, unsubscribe tokens, the email template, translations) stays in `src/` and is imported by the functions through the `@` alias; do not copy it into `supabase/`. Why: one source, bundled at deploy time.
- Calendar planning rules live in `src/lib/planner.ts` with tests in `src/test/planner.test.ts`; planned blocks use the browser client with RLS. Why: approvals persist only private task time.
- A migration that creates a table always includes, for that table: `GRANT` only to the roles that need it (only the operations and columns they use; `anon` gets nothing unless a page works signed out), `ALTER TABLE … ENABLE ROW LEVEL SECURITY`, and its policies. Why: migration 0007 revokes broad access, and a new table without these is either open to everyone or unusable.
- Every per-user table's `user_id` references `public.profiles(id) ON DELETE CASCADE`, and `delete-account` refuses a caller whose profile is gone. Why: a sign-in token outlives its deleted account for a while, and nothing may be saved for it.
- Do not edit a file whose header says it is generated (`src/routeTree.gen.ts`, `src/integrations/supabase/types.ts`, the function bundles).
