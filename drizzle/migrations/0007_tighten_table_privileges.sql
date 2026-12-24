-- ===== Jogosultság-szigorítás (nem része az eredeti migrációknak) =====
-- Akkor is véd, ha a projektben be van kapcsolva az "Automatically expose new tables".
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
-- A fenti sor csak a már meglévő táblákra hat; ez a később létrehozottakra is
-- (azokra, amelyeket a migrációt futtató szerepkör hoz létre).
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
REVOKE ALL ON public.profiles, public.task_occurrences, public.app_user_connections, public.google_calendar_channels FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (language, last_list_id, time_zone, digest_enabled, digest_hour, notifications_seen_at, availability, daily_max_minutes) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.task_occurrences TO authenticated;
