# BrightDay Planner

Build a mobile-first to-do web app for the public. Anyone can sign up, and each user sees only their own data (enforce this with row-level security in the database).

ACCOUNTS
- Sign up and log in with email or Google, plus password reset and account deletion.
- Everything is free. Store a "plan" field on each user (default "free") so paid plans can be added later. Do not build payments or show pricing.

HOME SCREEN: ALL MY LISTS
- Show all lists as cards. Each list has a name, color, icon, open task count and overdue count.
- Users can create, edit, reorder and delete lists.
- A floating "+" button adds a task quickly: only the title is required, and the list defaults to the last one used.

TASKS
- Fields: title, list, importance (high/medium/low), deadline (date, optional time), duration, notes, type (normal or study/exam).
- Study/exam tasks show a badge and a "days left" countdown.
- Inside a list, show title, importance, deadline, duration and subtask progress (such as 2/5). Tapping the task expands it to show its notes and all subtasks.

SUBTASKS
- Fields: title, done, duration, deadline, notes.
- If subtasks have durations, the task's duration is their sum. Otherwise the user enters it.
- Warn if a subtask's deadline is later than its task's deadline.

AUTOMATIC RANKING
- Sort open tasks within a list by importance, then by nearest deadline, then by longest duration. Tasks without a deadline come last within their importance level.
- Mark overdue tasks clearly. Completed tasks go to a collapsed section at the bottom.

LANGUAGE AND STYLE
- Hungarian and English interface with a switch in settings. Keep all text in translation files, and use the local date and time format.
- Colorful and friendly: each list's color carries through to its tasks. Rounded cards, large tap targets, readable contrast.
- Design for phones first, and adapt well to desktop.
- Include helpful empty states, loading states and error messages.

## How it runs (GitHub Pages variant)

The app started in Lovable; this copy runs without it:

- **Page:** a static single-page app (TanStack Router, React, Tailwind) on GitHub Pages at
  `https://csezire-mentorklub.github.io/brightday-planner-cc-pages/`.
- **Data and sign-in:** a Supabase project, from the browser with row-level security.
- **Server work:** three Supabase Edge Functions, built from `supabase/functions-src/`:
  `delete-account`, `daily-summary` (called hourly by `pg_cron`, sends through Resend) and
  `unsubscribe`.
- **Google Calendar:** not part of this variant. Google sign-in stays.

## Local development

Needs [Bun](https://bun.sh). Copy `.env.example` to `.env.local` and fill in the two public values.

```sh
bun install
bun run dev        # http://localhost:8080
bun run test
bun run build      # dist/, with dist/404.html for deep links
bun run preview    # the built app at http://localhost:8080/brightday-planner-cc-pages/
```

`BASE_PATH=/ bun run build` builds for a custom domain at the root.

## Publishing

- **Page:** every push to `main` runs `.github/workflows/pages.yml` (tests, build, Pages deploy).
- **Edge Functions:** `bun run build:functions` bundles them into `supabase/functions/<name>/index.js`;
  then `bunx supabase functions deploy --use-api --project-ref <ref>` uploads them (after
  `bunx supabase login`). Their settings are in `supabase/config.toml`.
- **Schema and schedule:** numbered migrations in `drizzle/migrations/`.
