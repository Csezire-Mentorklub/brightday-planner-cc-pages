-- A GitHub Pages-változat napi összefoglalója: a pg_cron óránként, minden óra 30.
-- percében hívja a `daily-summary` Edge Functiont, Authorization: Bearer <titok> fejléccel.
--
-- KÖZÖS ADATBÁZIS: a Vercel-változat (0011) minden óra elején küld. A két kör nem küld
-- kétszer: aki a saját órájában már megkapta a levelet, annak a profiles.digest_last_sent
-- mezője a mai nap, és a summaryDue szabály kihagyja. A :30-as kör így azoknak küld, akiket
-- a :00-s kör nem ért el (pl. a Vercel-változat hibája vagy leállása esetén). Második
-- védelemként a Resend azonos idempotencia-kulcsot (daily-summary-<user>-<nap>) kap.
--
-- A cím és a titok nincs a migrációban, a Supabase Vaultból jön. Felvitel előtt, egyszer:
--   select vault.create_secret('https://<projekt>.supabase.co/functions/v1', 'brightday_pages_functions_url');
--   select vault.create_secret('<ugyanaz, mint a daily-summary függvény CRON_SECRET-je>', 'brightday_pages_cron_secret');
-- Csere: select vault.update_secret(id, '<új érték>') a vault.secrets id-jával.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Egy hívás: POST <függvények címe>/<név>, a titokkal. A pg_net 2 percig vár a válaszra.
CREATE OR REPLACE FUNCTION public.call_edge_function(name text)
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'brightday_pages_functions_url') || '/' || name,
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'brightday_pages_cron_secret'),
      'Content-Type',
      'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$;

-- Csak az ütemező (postgres) hívhatja, a böngésző szerepkörei nem.
REVOKE EXECUTE ON FUNCTION public.call_edge_function(text) FROM PUBLIC, anon, authenticated;

-- Óránként, minden óra 30. percében.
SELECT cron.schedule(
  'brightday-pages-daily-summary',
  '30 * * * *',
  $$ SELECT public.call_edge_function('daily-summary') $$
);
