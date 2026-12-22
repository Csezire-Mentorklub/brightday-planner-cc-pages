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

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/a5a6d024-2676-42ee-a3fb-b7745de88267).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
