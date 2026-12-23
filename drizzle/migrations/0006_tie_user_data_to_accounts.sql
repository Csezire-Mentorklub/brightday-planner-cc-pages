-- Rows left behind by accounts that no longer exist (children go with their list by cascade).
DELETE FROM public.time_blocks WHERE user_id NOT IN (SELECT id FROM public.profiles);
DELETE FROM public.subtasks WHERE user_id NOT IN (SELECT id FROM public.profiles);
DELETE FROM public.task_occurrences WHERE user_id NOT IN (SELECT id FROM public.profiles);
DELETE FROM public.tasks WHERE user_id NOT IN (SELECT id FROM public.profiles);
DELETE FROM public.task_series WHERE user_id NOT IN (SELECT id FROM public.profiles);
DELETE FROM public.lists WHERE user_id NOT IN (SELECT id FROM public.profiles);
DELETE FROM public.app_user_connections WHERE user_id NOT IN (SELECT id FROM public.profiles);
DELETE FROM public.google_calendar_channels WHERE user_id NOT IN (SELECT id FROM public.profiles);

CREATE INDEX IF NOT EXISTS lists_user_id_idx ON public.lists (user_id);
CREATE INDEX IF NOT EXISTS tasks_user_id_idx ON public.tasks (user_id);
CREATE INDEX IF NOT EXISTS subtasks_user_id_idx ON public.subtasks (user_id);
CREATE INDEX IF NOT EXISTS task_series_user_id_idx ON public.task_series (user_id);
CREATE INDEX IF NOT EXISTS task_occurrences_user_id_idx ON public.task_occurrences (user_id);
CREATE INDEX IF NOT EXISTS time_blocks_user_id_idx ON public.time_blocks (user_id);
CREATE INDEX IF NOT EXISTS app_user_connections_user_id_idx ON public.app_user_connections (user_id);
CREATE INDEX IF NOT EXISTS google_calendar_channels_user_id_idx ON public.google_calendar_channels (user_id);

-- A profile exists exactly as long as its account does, so a row can no longer
-- be written for a deleted account, and deleting an account removes its data.
ALTER TABLE public.lists ADD CONSTRAINT lists_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.subtasks ADD CONSTRAINT subtasks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.task_series ADD CONSTRAINT task_series_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.task_occurrences ADD CONSTRAINT task_occurrences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.time_blocks ADD CONSTRAINT time_blocks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.app_user_connections ADD CONSTRAINT app_user_connections_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.google_calendar_channels ADD CONSTRAINT google_calendar_channels_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;