-- A Supabase a projekt "RLS automatikus bekapcsolása" beállításához létrehozta a
-- public.rls_auto_enable() eseményindító-függvényt (SECURITY DEFINER), amelyet
-- alapértelmezés szerint bárki meghívhatott a REST felületen. Csak az
-- eseményindító használja; a tulajdonos (postgres) jogát nem érinti.
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END
$$;
