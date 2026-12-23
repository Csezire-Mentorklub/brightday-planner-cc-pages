ALTER TABLE public.profiles
  ADD COLUMN availability jsonb NOT NULL DEFAULT '[{"on":false,"start":"09:00","end":"17:00"},{"on":true,"start":"09:00","end":"17:00"},{"on":true,"start":"09:00","end":"17:00"},{"on":true,"start":"09:00","end":"17:00"},{"on":true,"start":"09:00","end":"17:00"},{"on":true,"start":"09:00","end":"17:00"},{"on":false,"start":"09:00","end":"17:00"}]'::jsonb,
  ADD COLUMN daily_max_minutes integer NOT NULL DEFAULT 240 CHECK (daily_max_minutes BETWEEN 15 AND 1440);

GRANT UPDATE (availability, daily_max_minutes) ON public.profiles TO authenticated;

CREATE TABLE public.time_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  subtask_id uuid REFERENCES public.subtasks(id) ON DELETE CASCADE,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT time_blocks_end_after_start CHECK (end_at > start_at)
);

CREATE INDEX time_blocks_user_start_idx ON public.time_blocks (user_id, start_at);
CREATE INDEX time_blocks_task_id_idx ON public.time_blocks (task_id);
CREATE INDEX time_blocks_subtask_id_idx ON public.time_blocks (subtask_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.time_blocks TO authenticated;
GRANT ALL ON public.time_blocks TO service_role;
ALTER TABLE public.time_blocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own time blocks" ON public.time_blocks
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE POLICY "Users insert own time blocks" ON public.time_blocks
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (select auth.uid())
    AND task_id IN (SELECT t.id FROM public.tasks t WHERE t.user_id = (select auth.uid()))
    AND (subtask_id IS NULL OR subtask_id IN (
      SELECT s.id FROM public.subtasks s
      WHERE s.user_id = (select auth.uid()) AND s.task_id = time_blocks.task_id))
  );

CREATE POLICY "Users update own time blocks" ON public.time_blocks
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (
    user_id = (select auth.uid())
    AND task_id IN (SELECT t.id FROM public.tasks t WHERE t.user_id = (select auth.uid()))
    AND (subtask_id IS NULL OR subtask_id IN (
      SELECT s.id FROM public.subtasks s
      WHERE s.user_id = (select auth.uid()) AND s.task_id = time_blocks.task_id))
  );

CREATE POLICY "Users delete own time blocks" ON public.time_blocks
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.app_user_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  connector_id text NOT NULL,
  connection_key_ciphertext text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, connector_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_user_connections TO service_role;
ALTER TABLE public.app_user_connections ENABLE ROW LEVEL SECURITY;