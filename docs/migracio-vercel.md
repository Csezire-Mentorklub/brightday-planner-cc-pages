# Migrációs terv: Vercel + saját Supabase

Cél: az alkalmazás a Vercelen fut, a saját Supabase-projekttel
(`ggsibgcxpahrumoaietp`). A Lovable-től semmi nem függ.

Ez a [GitHub Pages-változat](migracio-github-pages.md) alternatívája. Ugyanabból
az állapotból indul: `brightday-planner-cc` repó, `main` ág (`4b05741`),
2026-12-25. Az adatbázisra vonatkozó megállapítások („Ami már kész”) ugyanazok,
mint ott.

---

## Mi a különbség a GitHub Pages-változathoz képest?

A Vercel szerverkódot is futtat, és a TanStack Start-ot közvetlenül
támogatja: Nitro-val buildel, és Vercel-build alatt magától a `vercel`
presetet választja. Ezért a kód nagy része változatlan marad.

| Rész | GitHub Pages | Vercel |
| --- | --- | --- |
| Felület | Átállás statikus SPA-ra, alútvonal, `404.html` | **Marad** a szerveroldali előállítás |
| Biztonsági fejlécek | Csak részben, `<meta>` taggel | **Marad** a `security-headers.ts` + `server.ts` |
| Fióktörlés | Új Edge Function | **Marad** a szerverfüggvény (`account.functions.ts`) |
| Napi e-mail logikája | Deno-ra másolva, Edge Functionben | **Marad** a `daily-summary.server.ts` és az útvonala |
| Napi e-mail ütemezése | `pg_cron` → Edge Function | `pg_cron` → Vercel-útvonal, vagy Vercel Schedules |
| E-mail-küldő | Saját szolgáltató (pl. Resend) | Ugyanaz |
| Google Naptár | Kikerül | **Megtartható**, saját Google OAuth-tal (opcionális, 5. lépés) |
| Build-konfiguráció | Saját Vite-konfig, nitro nélkül | Saját Vite-konfig, nitro **marad** |

---

## 0. Döntések a munka előtt

1. **Csomag:** a Hobby (ingyenes) csomag csak nem kereskedelmi célra
   használható. Tanfolyami projekthez ez rendben van, de ha később bevétel
   jön belőle, Pro csomag kell.
2. **Cím:** `<projekt>.vercel.app`, vagy saját domain a Vercelen beállítva.
   Az e-mail-küldéshez (SPF/DKIM) saját domain ajánlott.
3. **E-mail-szolgáltató:** pl. Resend, saját ellenőrzött domainnel. Érdemes
   ugyanezt SMTP-ként beállítani a Supabase hitelesítési leveleihez is.
4. **Ütemezés:** `pg_cron` a Supabase-ben (javasolt), vagy Vercel Schedules
   (lásd 3. lépés).
5. **Google Naptár:** megtartod-e (5. lépés), vagy egyelőre kiveszed, ahogy a
   GitHub Pages-tervben (ott a 2. lépés). Ez a legnagyobb tétel, és később is
   megcsinálható.

---

## 1. Build átállítása Vercelre

1. **`vite.config.ts`:** a `@lovable.dev/vite-tanstack-config` helyett saját
   konfiguráció, ugyanazokkal a pluginekkel, amelyeket a Lovable-csomag
   magában foglalt:
   - `tanstackStart({ server: { entry: "server" } })`, mert a `src/server.ts`
     wrapper marad;
   - `nitro()` a `nitro/vite`-ból, preset nélkül (Vercelen automatikus);
   - `@vitejs/plugin-react`, `@tailwindcss/vite`, `vite-tsconfig-paths`;
   - az `entities`-alias marad, mert az e-mail-renderelőnek kell.

   A Lovable-csomag ezeken felül hibanaplózó és sandbox-pluginokat is
   tartalmazott. Ezek nem kellenek.
2. **Prerender kikapcsolva:** egy ismert TanStack-hiba miatt a `vercel`
   presettel a prerender eltöri a buildet. Ez az alkalmazás amúgy sem
   használ prerendert.
3. **Lovable-részek törlése:**
   - `src/lib/lovable-error-reporting.ts` és a hívása a `__root.tsx`-ben;
   - `src/routes/lovable/email/transactional/preview.ts`;
   - `src/integrations/supabase/previewAuthStorage.ts` és a használata a
     `client.ts`-ben;
   - csomagok: `@lovable.dev/vite-tanstack-config`, `@lovable.dev/email-js`,
     `@lovable.dev/webhooks-js`.
4. **`client.ts`, `client.server.ts`:** a „generated” fejléc törlése, mert
   innentől a saját kódod. A szerveroldali URL-átírás (`serverSupabaseUrl`)
   maradhat: Vercelen a `SUPABASE_URL` és a `VITE_SUPABASE_URL` azonos, így
   az átírás nem lép működésbe.
5. **Bun-shim:** a Vercel Node-on futtatja a szervert, így ott a
   `navigator.language`-gond nem jön elő. Helyi futtatáshoz az `AGENTS.md`
   szerinti kerülőút marad. Hosszabb távon jobb, ha az `src/i18n/index.ts`
   eleve kezeli a hiányzó `navigator.language`-et.
6. A `server.ts` megjegyzése a tömörítésről („Hosting compresses every
   response at the edge”) Vercelen is igaz, a szabály marad.

Kész, ha `bun run build` hibátlan, és `vercel build` (vagy egy preview-deploy)
lefut.

---

## 2. E-mail-küldő cseréje

1. **`src/lib/email-templates/send-email.ts`:** a `sendLovableEmail` helyett
   a választott szolgáltató API-ja (pl. Resend, `fetch`-csel vagy a hivatalos
   csomaggal). Ugyanaz a `sendTemplateEmail` felület marad, így a
   `daily-summary.server.ts` alig változik.
   - Az idempotencia-kulcs megmarad.
   - A `link_outside_app` ág megszűnik, mert az a Lovable feladójának
     korlátja volt.
   - A Lovable `EmailAPIError` 429-es ágát a szolgáltató hibájára kell
     igazítani a `daily-summary.server.ts`-ben.
2. **Leiratkozás:** eddig a Lovable intézte. Kell egy új útvonal, pl.
   `src/routes/api/public/unsubscribe.ts`: aláírt token alapján
   `digest_enabled = false`, a linkje a levélbe kerül, mellé
   `List-Unsubscribe` és `List-Unsubscribe-Post` fejléc.
3. **A levél gombjának címe:** a `daily-summary.ts` útvonalban beégetett
   `lovable.app`-cím helyett `SITE_URL` környezeti változó. (A kód most
   `LOVABLE_SITE_URL`-t olvas; nevezd át.)

---

## 3. Napi e-mail ütemezése

A `/api/public/jobs/daily-summary` útvonal és a `daily-summary.server.ts`
marad. Csak az változik, hogy ki hívja meg óránként.

**A) `pg_cron` a Supabase-ben (javasolt)**

1. Új migráció: `drizzle/migrations/0011_schedule_daily_summary.sql`.
   - bekapcsolja a `pg_cron` és `pg_net` bővítményt;
   - a titkot a Supabase Vaultba teszi;
   - óránként `net.http_post`-tal hívja a
     `https://<cím>/api/public/jobs/daily-summary` címet,
     `Authorization: Bearer <titok>` fejléccel.
2. `src/integrations/supabase/cron-auth.ts`: a `LOVABLE_CRON_SECRET` helyett
   `CRON_SECRET` (és opcionálisan `CRON_SECRET_PREVIOUS` a titok cseréjéhez).
   A logika marad.

Előnye: pontosan óránként fut, a csomagtól függetlenül, és egy helyen van az
adatbázissal.

**B) Vercel Schedules**

A régi Vercel Cron Jobs a Hobby csomagban csak naponta egyszer futhat. Az
újabb Vercel Schedules Hobby csomagban is futhat 15 percenként, 15 perces
csúszással. Az óránkénti futás ezzel is megoldható. A `summaryDue` szabály
(„eljött a felhasználó órája, és ma még nem ment ki”) elviseli a csúszást.

Ilyenkor a hívást a Vercel hitelesíti, és a `cron-auth.ts`-t ehhez kell
igazítani.

**Futási idő:** Hobby csomagban egy függvény legfeljebb 300 másodpercig
futhat. A kód most futásonként legfeljebb 200 levelet küld (`MAX_SENDS`), a
maradék a következő órában megy ki. A kis felhasználószámhoz ez bőven elég.

---

## 4. Környezeti változók a Vercelen

Settings → Environment Variables, Production és Preview környezetre:

| Változó | Hol látszik | Megjegyzés |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` | böngésző | nyilvános értékek |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | szerver | ugyanazok az értékek |
| `SUPABASE_SERVICE_ROLE_KEY` | csak szerver | fióktörlés, napi e-mail |
| `RESEND_API_KEY` (vagy a választott szolgáltatóé) | csak szerver | |
| `CRON_SECRET` | csak szerver | ugyanaz, mint a Vaultban |
| `SITE_URL` | csak szerver | a levelek gombjához |
| `UNSUBSCRIBE_SECRET` | csak szerver | a leiratkozó tokenhez |
| `APP_TRUSTED_ORIGINS` | csak szerver | ha saját domain vagy több cím van |

A Google Naptár megtartásához még (5. lépés): `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `APP_USER_CONNECTION_KEY_SECRET`.

A `LOVABLE_API_KEY`, `LOVABLE_SEND_URL` és `LOVABLE_CRON_SECRET*` változókra
nincs többé szükség.

---

## 5. Google Naptár: megtartás saját OAuth-tal (opcionális)

Most a Lovable connector-gateway (`connector-gateway.lovable.dev`) intézi a
Google-bejelentkezést, a tokeneket és a Google API-hívásokat. Az
`app_user_connections` táblában csak a Lovable-kapcsolat kulcsa van,
titkosítva. Ezt kell kiváltani:

1. **Google Cloud Console:**
   - OAuth-kliens (Web application), redirect URI:
     `https://<cím>/api/oauth/google/return`;
   - jogosultság: `calendar.events.readonly`, ahogy most.
   - Ez „érzékeny” jogosultság: a Google ellenőrzése nélkül a felhasználók
     figyelmeztetést látnak, és a tesztfelhasználók száma korlátozott. Kis
     körben (tesztfelhasználóként felvéve) ellenőrzés nélkül is működik.
2. **Új modul `src/lib/google-oauth.server.ts`** (a
   `src/integrations/lovable/appUserConnector.ts` helyett):
   - engedélykérő URL összeállítása (`access_type=offline`,
     `prompt=consent`, aláírt `state` a felhasználóval);
   - a visszatérő kód cseréje tokenekre;
   - az access token frissítése a refresh tokennel;
   - visszavonás (`revoke`) bontáskor.
3. **Tárolás:** az `app_user_connections` táblában a Lovable-kulcs helyett a
   Google refresh token, a meglévő titkosítással
   (`connectionKeyCrypto.server.ts`). Az access token csak memóriában él.
   Ha a séma ehhez kevés, új számozott migráció kell, a GRANT/RLS-szabály
   szerint.
4. **`google-calendar.server.ts`:** a gateway-proxy hívásai helyett közvetlen
   hívások a `https://www.googleapis.com/calendar/v3/...` címre, saját
   access tokennel. A tiszta szabályok (`google-events.ts`) és tesztjeik
   változatlanok.
5. **Push-értesítések:** a `/api/public/google-calendar/push` útvonal marad,
   a címe a Vercel-cím lesz. A csatornákat naponta megújító
   `/api/public/jobs/google-calendar-channels` hívását ugyanaz az ütemező
   végzi, mint a napi e-mailét (`pg_cron`, naponta).
6. **`app-origin.ts`:** a `trustedAppOrigin` marad, az `APP_TRUSTED_ORIGINS`-be
   kerül a Vercel-cím és a saját domain.
7. A meglévő Lovable-kapcsolatok nem vihetők át. Mivel most nincs egy sem
   (az `app_user_connections` tábla üres), ez nem gond.

Ha a Google Naptár egyelőre kimarad, a GitHub Pages-terv 2. lépését kell
követni (a Google Naptár kódjának és sémájának kivezetése).

---

## 6. Supabase-beállítások

1. **Authentication → URL Configuration:**
   - Site URL: a Vercel-cím (saját domain, ha van).
   - Redirect URLs: `<cím>/`, `<cím>/reset-password`. A preview-deployokhoz
     `https://<projekt>-*.vercel.app/**`. A `http://localhost:8080/**`
     maradjon a fejlesztéshez.
2. **Google-belépés:** a Google Cloud Console-ban az OAuth-kliens
   *Authorized JavaScript origins* listájába felvenni a Vercel-címet.
3. **SMTP:** a választott e-mail-szolgáltató.
4. **Migrációs napló:** a `0000`–`0007` migráció nem szerepel a Supabase
   migrációs naplójában. Ha a CLI-vel töltesz fel migrációt, előbb
   `supabase migration repair`.

---

## 7. Közzététel

1. Vercel → Add New Project → a `Csezire-Mentorklub/brightday-planner-cc`
   repó importálása. A Vercel felismeri a TanStack Startot; ha mégsem,
   `vercel.json`: `{ "framework": "tanstack-start" }`.
2. Install command: `bun install`. A Vercel a `bun.lock` alapján magától is
   felismerheti.
3. Környezeti változók: 4. lépés.
4. Minden push a `main`-re éles deploy lesz, minden más ág preview-deploy.
   A preview-k is a saját (éles) Supabase-t használják; ha ez gond, egy
   második Supabase-projekt kell tesztre.
5. A tesztek nem futnak automatikusan a Vercelen. Érdemes egy GitHub Actions
   workflow-t felvenni (`bun run test`, `bun run lint`), vagy a build
   parancsba beletenni a teszteket.

---

## 8. `AGENTS.md` frissítése

- A „What still depends on Lovable” rész törlése.
- Új rész a Vercelről:
  - hosting, környezeti változók, preview-deployok;
  - az ütemezés `pg_cron`-nal (vagy Vercel Schedules-szal);
  - e-mail a választott szolgáltatón, leiratkozó útvonallal.
- A napi e-mail szabálya marad, csak az ütemező neve változik.
- Ha a Google Naptár marad: a szabályok maradnak, a „connector gateway”
  helyett saját OAuth és közvetlen Google API. Ha kimarad: a
  Google-szabályok törlése.
- `README.md`: helyi futtatás, Vercel-deploy, környezeti változók.

---

## 9. Tesztelés és átállás

1. Preview-deployon végigpróbálni:
   - regisztráció és e-mail-megerősítés;
   - belépés jelszóval és Google-lel;
   - jelszócsere és jelszó-visszaállítás;
   - listák és feladatok, ismétlődő feladat lezárása;
   - értesítések és tervező;
   - fióktörlés;
   - a biztonsági fejlécek megléte (böngésző devtools → Network).
2. A napi e-mail útvonal kézi hívása a titokkal (`curl -X POST -H
   "Authorization: Bearer …"`):
   - megérkezik-e a levél;
   - működik-e a leiratkozás;
   - a második hívás nem küld-e újra.
3. Ha a Google Naptár marad: összekötés, események megjelenése, ütközés
   jelzése push-értesítés után, bontás.
4. Éles deploy, ugyanez a próbasor.
5. **A Lovable-es változat leállítása:** az a régi, Lovable Cloud-os
   adatbázisból dolgozik, és az ütemezője tovább küldi a napi levelet.
   Kapcsold ki a publikálást és a napi összefoglalót a Lovable-projektben.

---

## Kockázatok, nyitott kérdések

- **Hobby-feltételek:** kereskedelmi használathoz Pro csomag kell.
- **Preview-deployok és éles adatbázis:** a preview-k az éles Supabase-be
  írnak, hacsak nincs külön tesztprojekt.
- **Google-ellenőrzés:** a `calendar.events.readonly` érzékeny jogosultság.
  Szélesebb körű használathoz a Google ellenőrzése kell, ami időbe telik.
- **Kézbesíthetőség:** saját domain és SPF/DKIM nélkül a levelek a spambe
  kerülhetnek.
- **Ingyenes Supabase-csomag:** egy hét tétlenség után a projekt szünetel,
  és ilyenkor a `pg_cron` sem fut.

## Javasolt sorrend

1. → 2. → 3. → 4. → 6. → 7. (ekkor Google Naptár nélkül, vagy kikapcsolt
Google Naptárral éles) → 5. (ha kell) → 8. → 9.

Egy külön ágon, kis commitokban, minden commit után zöld tesztekkel.

---

Források (2026-12-25-i állapot):
- [Vercel: TanStack Start](https://vercel.com/docs/frameworks/full-stack/tanstack-start)
- [Vercel: Cron Jobs használat és árak](https://vercel.com/docs/cron-jobs/usage-and-pricing)
- [Vercel: Schedules](https://vercel.com/docs/schedules)
- [Vercel: függvények maximális futási ideje](https://vercel.com/docs/functions/configuring-functions/duration)
- [TanStack Router issue #6562 (prerender + vercel preset)](https://github.com/TanStack/router/issues/6562)
