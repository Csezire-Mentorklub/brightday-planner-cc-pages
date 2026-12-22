CREATE OR REPLACE FUNCTION public.keep_digest_day_on_zone_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  old_today date;
  new_today date;
BEGIN
  IF old.digest_last_sent IS NULL OR new.time_zone IS NOT DISTINCT FROM old.time_zone THEN
    RETURN new;
  END IF;
  BEGIN
    old_today := (now() AT TIME ZONE coalesce(old.time_zone, 'Europe/Budapest'))::date;
    new_today := (now() AT TIME ZONE coalesce(new.time_zone, 'Europe/Budapest'))::date;
  EXCEPTION WHEN OTHERS THEN
    RETURN new; -- unknown time zone name: leave the day as it is
  END;
  IF old.digest_last_sent >= old_today THEN
    -- today's summary already went out: it counts for today in the new zone too
    new.digest_last_sent := new_today;
  ELSE
    -- not sent yet today: stay due in the new zone
    new.digest_last_sent := least(old.digest_last_sent, new_today - 1);
  END IF;
  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.keep_digest_day_on_zone_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS keep_digest_day_on_zone_change ON public.profiles;
CREATE TRIGGER keep_digest_day_on_zone_change
BEFORE UPDATE OF time_zone ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.keep_digest_day_on_zone_change();