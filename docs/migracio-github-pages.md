# Migrációs terv: GitHub Pages + saját Supabase

Cél: a felület statikus oldalként fut a GitHub Pages-en. Minden szerveroldali
feladat a saját Supabase-projektben fut. A Lovable-től semmi nem függ.

Alap: a `brightday-planner-cc` repó `main` ága (`4b05741`) és a
`brightday-planner-cc` Supabase-projekt (`ggsibgcxpahrumoaietp`, eu-west-1),
2026-12-25-i állapot.

Alternatíva: [Vercel-változat](migracio-vercel.md). Ott a szerverkód nagy része
változatlanul maradhat.

---

## Ami már kész

Ezt a Supabase-projekten és a repóban ellenőriztem:

- **Adatbázis:** mind a 9 tábla megvan, mindegyiken be van kapcsolva a
  sorszintű védelem (RLS): `profiles`, `lists`, `tasks`, `subtasks`,
  `task_series`, `task_occurrences`, `time_blocks`, `app_user_connections`,
  `google_calendar_channels`.
- **Adatbázis-függvények és triggerek:** `advance_recurring_task`,
  `cleanup_task_series`, `handle_new_user` (`on_auth_user_created` trigger),
  `keep_digest_day_on_zone_change`, `rls_auto_enable`.
- **Adatok:** 2 felhasználó, a helyi futtatás ide ír (`.env.local`). Adatot
  nem kell költöztetni.
- **Bejelentkezés:** e-mail + jelszó és Google-belépés is közvetlenül a saját
  Supabase-en fut (`supabase.auth.signInWithOAuth`). Ehhez nem kell szerver,
  statikus oldalról is működik.
- **Jelszószabályok:** a kiszivárgott jelszavak ellenőrzése (`pwned.ts`) a
  böngészőből fut, ehhez sem kell szerver.

Apró eltérés: a Supabase migrációs naplója csak a `0008`–`0010` migrációkat
mutatja, a `0000`–`0007` máshogy került fel (pl. SQL-szerkesztőből). A séma
ettől még teljes. Ha a Supabase CLI-vel akarsz migrálni, előbb a naplót kell
rendbe tenni: `supabase migration repair`.

## Ami még a Lovable-től vagy saját szervertől függ

| Rész | Most | Migráció után |
| --- | --- | --- |
| Felület | TanStack Start szerveroldali oldal-előállítással (nitro, Cloudflare Worker) | Statikus SPA a GitHub Pages-en |
| Biztonsági fejlécek (`src/lib/security-headers.ts`, `src/server.ts`) | A saját szerver küldi | Részben `<meta>` tag (lásd 5.4) |
| Fióktörlés (`src/lib/account.functions.ts`) | Szerverfüggvény, admin kulccsal | Supabase Edge Function `delete-account` |
| Napi e-mail (`/api/public/jobs/daily-summary`) | Lovable-ütemező + Lovable e-mail API | `pg_cron` → Edge Function `daily-summary` + saját e-mail-szolgáltató |
| Google Naptár | Lovable connector (`appUserConnector.ts`) | **Kikerül** (lásd 2.) |
| Hibajelentés (`src/lib/lovable-error-reporting.ts`) | Lovable | Kikerül |
| E-mail-előnézet (`/lovable/email/transactional/preview`) | Lovable | Kikerül |

---

## 0. Döntések a munka előtt

1. **Cím:** `csezire-mentorklub.github.io/brightday-planner-cc/` (alútvonal)
   vagy saját domain. Saját domainnel egyszerűbb, és az e-mail-küldéshez
   (SPF/DKIM) úgyis kell egy domain.
2. **Repó láthatósága:** privát repóból a Pages csak fizetős GitHub-csomaggal
   publikál. Nyilvánossá tétel előtt nézd át a git-történetet. A
   `.env.local` nincs benne, de a régi Lovable-azonosítók igen.
3. **E-mail-szolgáltató:** pl. Resend, saját ellenőrzött domainnel. Ugyanezt
   érdemes SMTP-ként beállítani a Supabase hitelesítési leveleihez
   (megerősítés, jelszó-visszaállítás), mert a beépített levelező óránként
   csak néhány levelet enged.
4. **Google Naptár:** a terv kiveszi. Később visszahozható Edge
   Functionökkel, saját Google OAuth-klienssel és titkosított token-tárolással.
   Ez külön projekt, mert most a teljes Google-kapcsolatot a Lovable
   connectora intézi.

---

## 1. Supabase-projekt kiegészítése

1. **Bővítmények bekapcsolása:** `pg_cron` és `pg_net` (most egyik sincs
   telepítve). Egy új, számozott migrációban:
   `drizzle/migrations/0011_enable_scheduling.sql`.
2. **Google Naptár sémája:** az `app_user_connections` és
   `google_calendar_channels` tábla és a `time_blocks.google_conflict_at`
   oszlop törlése egy új migrációban (`0012_remove_google_calendar.sql`). A
   `time_blocks` marad, mert a naptári tervezés Google nélkül is működik.
   Mindkét tábla üres, így adat nem vész el.
3. **Authentication → URL Configuration:**
   - Site URL: a Pages-cím, alútvonallal együtt, ha van.
   - Redirect URLs: `<cím>/`, `<cím>/reset-password`. A
     `http://localhost:8080/**` maradjon a fejlesztéshez.
4. **Google provider:** a Google Cloud Console-ban az OAuth-kliens
   *Authorized JavaScript origins* listájába felvenni a Pages-címet. A
   visszatérési cím a Supabase-é (`…supabase.co/auth/v1/callback`), az nem
   változik.
5. **SMTP:** a 0.3. pontban választott szolgáltató.

---

## 2. Google Naptár kivezetése a kódból

Törlendő:

- `src/lib/google-calendar.functions.ts`, `src/lib/google-calendar.server.ts`
- `src/lib/google-events.ts` és `src/test/google-events.test.ts`
- `src/lib/appUserConnections.server.ts`, `src/lib/connectionKeyCrypto.server.ts`
- `src/integrations/lovable/appUserConnector.ts` (utána a `src/integrations/lovable/` mappa üres)
- `src/routes/api/oauth/google/return.ts`
- `src/routes/api/public/google-calendar/push.ts`
- `src/routes/api/public/jobs/google-calendar-channels.ts`
- `src/hooks/use-google-calendar.ts`
- `src/components/calendar/GoogleCalendarSettings.tsx`
- `src/lib/app-origin.ts` és `src/test/app-origin.test.ts`. Csak a Google
  Naptár visszatérési címéhez kellett; törlés előtt ellenőrizni, hogy más nem
  használja.

Módosítandó:

- `src/routes/_authenticated/calendar.tsx`, `settings.tsx`, `route.tsx`,
  `src/components/calendar/TimeGrid.tsx`: a Google-események és a
  Google-beállítások kiszedése.
- `src/lib/notifications.ts`, `src/lib/todo-data.ts`: a
  `google_conflict_at`-alapú értesítések kiszedése.
- `src/i18n/en.ts`, `src/i18n/hu.ts`: a Google Naptár szövegeinek törlése
  mindkét nyelvből. A Google-belépés szövegei maradnak.
- `src/lib/security-headers.ts`: a megjegyzés szerint a
  `Cross-Origin-Opener-Policy` a Google Naptár felugró ablaka miatt maradt
  ki. Ez az ok megszűnik, de az 5.4 pont szerint a fájl amúgy is átalakul.
- `src/integrations/supabase/types.ts`: újragenerálás a módosított sémából.

**Marad:** `src/components/todo/GoogleButton.tsx` és a Google-belépés az
`auth.tsx`-ben.

Kész, ha a `bun run test` és a `bun run lint` hibátlan, és a Google Naptárra
nincs több hivatkozás.

---

## 3. Fióktörlés → Edge Function `delete-account`

`supabase/functions/delete-account/index.ts`:

1. Csak bejelentkezett hívást fogad (JWT-ellenőrzés bekapcsolva).
2. Ha a hívónak nincs `profiles` sora, elutasít. Ez ugyanaz a szabály, mint a
   mostani `requireExistingAccount`.
3. A service role kulccsal, ami csak a függvény környezetében van,
   `auth.admin.deleteUser(userId)`. A `profiles(id) ON DELETE CASCADE` miatt
   minden adat vele törlődik. A mostani lépésenkénti törlés biztonsági
   hálóként megtartható.
4. `settings.tsx`: a `useServerFn(deleteAccount)` helyett
   `supabase.functions.invoke("delete-account")`, utána kijelentkeztetés és a
   `session-cache` ürítése.

Törlendő: `src/lib/account.functions.ts`, `src/lib/account.server.ts`. A
`src/test/account-deletion.test.ts`-t át kell írni: a törlés logikája
kerüljön egy tiszta modulba, a függvény azt hívja, a teszt pedig azt
ellenőrzi.

---

## 4. Napi e-mail → `pg_cron` + Edge Function `daily-summary`

1. **Logika:** a `runDailySummaries` (`src/lib/daily-summary.server.ts`)
   átkerül egy Deno-alapú Edge Functionbe. A közös szabályok
   (`summaryDue`, `addDays`, `isPast` a `src/lib/recurrence.ts`-ből, a
   `rollMissed` a `src/lib/recurrence-sync.ts`-ből) egy helyen maradjanak:
   egy szkript másolja őket a `supabase/functions/_shared/` mappába, és egy
   teszt ellenőrzi, hogy a másolat azonos az eredetivel. (Másik lehetőség:
   deploy előtt esbuild-del egy fájlba csomagolni.)
2. **Küldés:** a `@lovable.dev/email-js` helyett a választott szolgáltató
   API-ja (pl. Resend, `fetch`-csel).
   - A sablon (`src/lib/email-templates/daily-summary.tsx`, React Email)
     marad, renderelés: `npm:@react-email/render`.
   - Az idempotencia-kulcs (`daily-summary-<user>-<nap>`) marad.
   - A `link_outside_app` kerülőút megszűnik, mert az a Lovable feladójának
     korlátja volt.
   - A 429-es ág (kimerült küldési keret) a szolgáltató hibakódjára igazítva
     marad.
3. **Leiratkozás:** eddig a Lovable intézte. Kell egy kis Edge Function
   `unsubscribe`, ami aláírt tokennel `digest_enabled = false`-ra állít.
   Ennek a linkje kerüljön a levélbe, és mellé `List-Unsubscribe` fejléc.
4. **Ütemezés:** `pg_cron` óránként a `pg_net`-tel `POST`-ol a függvénynek. A
   titok a Supabase Vaultban van, és `Authorization: Bearer` fejlécben megy.
   Az ellenőrzés logikája ugyanaz, mint a mostani `cron-auth.ts`-ben.
5. **A levél gombjának címe:** `SITE_URL` környezeti változóból jön, a
   beégetett `lovable.app`-cím törlendő.
6. **Edge Function-titkok:** `RESEND_API_KEY`, `CRON_SECRET`, `SITE_URL`,
   `UNSUBSCRIBE_SECRET`. A `SUPABASE_SERVICE_ROLE_KEY` automatikusan
   elérhető.

Törlendő: `src/routes/api/public/jobs/daily-summary.ts`,
`src/lib/daily-summary.server.ts` (átkerült a függvénybe),
`src/lib/email-templates/send-email.ts`,
`src/routes/lovable/email/transactional/preview.ts`,
`src/integrations/supabase/cron-auth.ts`.

A `src/test/daily-summary.test.ts` marad, mert a `summaryDue` szabályt teszteli.

---

## 5. Felület → statikus SPA

1. **Build:** a `@lovable.dev/vite-tanstack-config` helyére saját
   `vite.config.ts` kerül: TanStack Start SPA módban, vagy sima TanStack
   Router-alkalmazásként, `@vitejs/plugin-react`, `@tailwindcss/vite` és
   `vite-tsconfig-paths` pluginekkel. A nitro/Cloudflare kimenet kikerül. Az
   `entities`-alias csak az e-mail-renderelőnek kellett, ezért törölhető.
2. **Szerveroldali fájlok törlése:**
   - `src/server.ts`, `src/start.ts`, `src/lib/error-capture.ts`,
     `src/lib/error-page.ts`, ha csak a szerver használja;
   - `src/lib/lovable-error-reporting.ts`;
   - `src/integrations/supabase/` alól: `auth-middleware.ts`,
     `auth-attacher.ts`, `client.server.ts`, `previewAuthStorage.ts`;
   - csomagok: `nitro`, `@lovable.dev/*`, `postgres` (ha csak a drizzle-kit
     használja, akkor maradhat fejlesztői függőségként).
3. **Böngészős kliens (`client.ts`):** csak `VITE_SUPABASE_URL` és
   `VITE_SUPABASE_PUBLISHABLE_KEY` kell. Ezek nyilvánosak, build közben
   kerülnek be. A szerveroldali URL-átírás és a Lovable-előnézet tárolója
   kikerül.
4. **Biztonsági fejlécek:** a GitHub Pages nem enged saját HTTP-fejlécet.
   - A Content-Security-Policy `<meta http-equiv>` tagként mehet az
     `index.html`-be. A `frame-ancestors` így nem működik; ez elfogadható
     kockázat, vagy saját domainnel Cloudflare-proxy mögött pótolható.
   - Az `X-Frame-Options`, a `Strict-Transport-Security` és a
     `Permissions-Policy` elvész. A HTTPS-t a Pages kikényszeríti.
   - Mivel nincs többé szerveroldali előállítás, a `script-src`-ből
     valószínűleg kivehető az `'unsafe-inline'`.
   - A `security-headers.test.ts`-t át kell írni a meta-tag előállítására.
5. **Alútvonal (ha nincs saját domain):**
   - Vite `base: "/brightday-planner-cc/"` és a router `basepath`-ja.
   - Az `auth.tsx` visszatérési címei (`emailRedirectTo`,
     `redirectTo: …/reset-password`, a Google-belépés `redirectTo`-ja)
     `window.location.origin` helyett `origin + base` alapján épüljenek.
6. **Mélylinkek:** a Pages nem ismeri az SPA-útvonalakat. Build után az
   `index.html` másolatát `404.html` néven is ki kell tenni, különben
   például a `/reset-password` vagy a `/lists/<id>` újratöltéskor 404-et ad.
7. **Bun-shim:** az `AGENTS.md` szerinti `navigator.language`-kerülőút csak a
   szerveroldali előállítás miatt kellett, ezért megszűnik.
8. A `src/routes/api` és `src/routes/lovable` mappa törlése, utána a
   `routeTree.gen.ts` újragenerálódik. (Most is van benne egy nem commitolt
   változás, ezt előbb rendezni kell.)

---

## 6. Közzététel GitHub Actions-szel

`.github/workflows/pages.yml`:

1. `push` a `main`-re → Bun telepítése, `bun install`, `bun run test`,
   `bun run build`, a `404.html` másolása.
2. `actions/upload-pages-artifact`, majd `actions/deploy-pages`.
3. A `VITE_SUPABASE_URL` és `VITE_SUPABASE_PUBLISHABLE_KEY` repó-változóként
   (Settings → Secrets and variables → Variables).
4. Repó-beállítás: Settings → Pages → Source: „GitHub Actions”.

Az Edge Functionöket és a migrációkat a Supabase CLI tölti fel: kézzel, vagy
egy második workflow-val, `SUPABASE_ACCESS_TOKEN` titokkal.

---

## 7. `AGENTS.md` frissítése

- A „What still depends on Lovable” rész törlése.
- Új szabályok:
  - szerveroldali kód csak a `supabase/functions/` alatt lehet;
  - a fióktörlés és a napi e-mail Edge Functionben fut, az ütemezést a
    `pg_cron` végzi;
  - e-mail csak a választott szolgáltatón keresztül megy;
  - a titkok az Edge Function-titkok között vannak;
  - a biztonsági szabályok `<meta>` tagként kerülnek az oldalba.
- A Google Naptár szabályainak törlése (planner Google-része, push, channel,
  `app-origin`). A „server code is only used for…” mondat átírása.
- **Marad:** a kétnyelvű szövegek, a `ranking.ts`, a `recurrence.ts` +
  `advance_recurring_task`, a `notifications.ts`, a `summaryDue`, az
  `lc-<color>` színek, a migrációs GRANT/RLS-szabály és az
  `ON DELETE CASCADE`.
- `README.md`: helyi futtatás, build és deploy leírása.

---

## 8. Tesztelés és átállás

1. Helyben, `bun run build` + `bun run preview`, végigpróbálni:
   - regisztráció és e-mail-megerősítés;
   - belépés jelszóval és Google-lel;
   - jelszócsere és jelszó-visszaállítás;
   - listák és feladatok;
   - ismétlődő feladat lezárása;
   - értesítések és tervező;
   - fióktörlés.
2. A `daily-summary` kézi hívása egy tesztfiókkal, a beállított órában:
   - megérkezik-e a levél;
   - működik-e a leiratkozás;
   - a második hívás nem küld-e újra.
3. Első Pages-közzététel, és ugyanez a próbasor élesben. Egy mélylinket
   újratöltéssel is ki kell próbálni.
4. **A Lovable-es változat leállítása:** az a régi, Lovable Cloud-os
   adatbázisból dolgozik, és az ütemezője továbbra is küldi a napi levelet.
   Kapcsold ki a Lovable-projektben a publikálást és a napi összefoglalót,
   hogy ne maradjon két élő példány.

---

## Kockázatok, nyitott kérdések

- **Biztonsági fejlécek:** a Pages-en csak meta-taggel pótolhatók részben (5.4).
- **Közös kód az Edge Functionnel:** a másolatok egyezését teszttel kell
  őrizni.
- **Kézbesíthetőség:** saját domain és SPF/DKIM nélkül a levelek a spambe
  kerülhetnek.
- **Ingyenes Supabase-csomag:** egy hét tétlenség után a projekt szünetel, és
  ilyenkor a napi e-mail sem megy ki.
- **Google Naptár:** a funkció kiesik, amíg nem készül hozzá saját
  megvalósítás.

## Javasolt sorrend

1. → 2. → 5. (ekkor a felület már statikusan fut helyben, a saját
Supabase-szel) → 3. → 4. → 6. → 7. → 8.

Egy külön ágon, kis commitokban, minden commit után zöld tesztekkel.
