-- A táblák létrehozásakor az alapértelmezett jogosultságokból a bejelentkezett
-- szerepkör a négy alapművelet mellett TRUNCATE, REFERENCES és TRIGGER jogot is
-- kapott. A TRUNCATE kikerüli a sorszintű védelmet, és egyik sem kell az appnak.
REVOKE TRUNCATE, REFERENCES, TRIGGER
  ON public.lists, public.tasks, public.subtasks, public.task_series, public.time_blocks
  FROM authenticated;

-- A később létrehozott táblák se kapjanak semmit maguktól: minden migráció maga
-- adja meg a szükséges GRANT-okat (lásd AGENTS.md).
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
