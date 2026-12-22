-- Repeat rules
CREATE TABLE public.task_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  frequency text NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly', 'custom')),
  interval_days integer NOT NULL DEFAULT 1 CHECK (interval_days BETWEEN 1 AND 3650),
  weekdays smallint[] NOT NULL DEFAULT '{}',
  month_day smallint CHECK (month_day IS NULL OR month_day BETWEEN 1 AND 31),
  end_date date,
  missed_policy text NOT NULL DEFAULT 'stay' CHECK (missed_policy IN ('stay', 'skip')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.task_series.weekdays IS '0 = Sunday ... 6 = Saturday';
CREATE INDEX task_series_user_id_idx ON public.task_series (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_series TO authenticated;
GRANT ALL ON public.task_series TO service_role;
ALTER TABLE public.task_series ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own series" ON public.task_series FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Users insert own series" ON public.task_series FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users update own series" ON public.task_series FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users delete own series" ON public.task_series FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

-- Tasks: link to a repeat rule
ALTER TABLE public.tasks
  ADD COLUMN series_id uuid REFERENCES public.task_series(id) ON DELETE SET NULL,
  ADD COLUMN series_base jsonb;
COMMENT ON COLUMN public.tasks.series_base IS 'Usual values to restore on the next occurrence after a change to this occurrence only';
CREATE INDEX tasks_series_id_idx ON public.tasks (series_id);

-- Occurrence history
CREATE TABLE public.task_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  series_id uuid NOT NULL REFERENCES public.task_series(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  due_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('completed', 'skipped', 'missed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX task_occurrences_series_idx ON public.task_occurrences (series_id, due_date DESC);
CREATE INDEX task_occurrences_user_id_idx ON public.task_occurrences (user_id);
CREATE INDEX task_occurrences_task_id_idx ON public.task_occurrences (task_id);
GRANT SELECT, INSERT, DELETE ON public.task_occurrences TO authenticated;
GRANT ALL ON public.task_occurrences TO service_role;
ALTER TABLE public.task_occurrences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own occurrences" ON public.task_occurrences FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Users insert own occurrences" ON public.task_occurrences FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid())
    AND series_id IN (SELECT id FROM public.task_series WHERE user_id = (select auth.uid())));
CREATE POLICY "Users delete own occurrences" ON public.task_occurrences FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

-- Remove a repeat rule once no task uses it any more
CREATE FUNCTION public.cleanup_task_series()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.series_id IS NOT NULL THEN
    DELETE FROM public.task_series s
    WHERE s.id = OLD.series_id
      AND NOT EXISTS (SELECT 1 FROM public.tasks t WHERE t.series_id = s.id);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cleanup_task_series() FROM public, anon;
CREATE TRIGGER tasks_cleanup_series
  AFTER DELETE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_task_series();

-- Closes the current occurrence of a repeating task and moves on to the next one.
-- p_dates: the occurrence dates to record with p_outcome; the first must be the task's current date.
CREATE FUNCTION public.advance_recurring_task(
  p_task_id uuid,
  p_outcome text,
  p_dates date[],
  p_next_date date
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v public.tasks%ROWTYPE;
  b jsonb;
  v_shift integer;
  v_new_id uuid;
  v_list uuid;
BEGIN
  IF p_outcome NOT IN ('completed', 'skipped', 'missed')
     OR coalesce(array_length(p_dates, 1), 0) = 0
     OR array_length(p_dates, 1) > 400 THEN
    RAISE EXCEPTION 'invalid arguments';
  END IF;
  IF p_outcome <> 'completed' AND p_next_date IS NULL THEN
    RAISE EXCEPTION 'a next date is required';
  END IF;

  SELECT * INTO v FROM public.tasks WHERE id = p_task_id FOR UPDATE;
  IF NOT FOUND OR v.completed OR v.series_id IS NULL
     OR v.deadline_date IS DISTINCT FROM p_dates[1] THEN
    RETURN false;
  END IF;

  b := coalesce(v.series_base, '{}'::jsonb);
  v_shift := p_next_date - coalesce((b->>'deadline_date')::date, v.deadline_date);
  v_list := coalesce(
    (SELECT l.id FROM public.lists l WHERE l.id = (b->>'list_id')::uuid),
    v.list_id
  );

  INSERT INTO public.task_occurrences (user_id, series_id, task_id, due_date, status)
  SELECT v.user_id, v.series_id, CASE WHEN p_outcome = 'completed' THEN v.id END, d, p_outcome
  FROM unnest(p_dates) AS d;

  IF p_outcome = 'completed' THEN
    UPDATE public.tasks SET completed = true, completed_at = now() WHERE id = v.id;

    IF p_next_date IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.series_id = v.series_id AND t.completed = false AND t.id <> v.id
    ) THEN
      INSERT INTO public.tasks (
        user_id, list_id, title, importance, deadline_date, deadline_time,
        duration_minutes, notes, type, series_id
      ) VALUES (
        v.user_id,
        v_list,
        coalesce(b->>'title', v.title),
        coalesce(b->>'importance', v.importance),
        p_next_date,
        CASE WHEN b ? 'deadline_time' THEN (b->>'deadline_time')::time ELSE v.deadline_time END,
        CASE WHEN b ? 'duration_minutes' THEN (b->>'duration_minutes')::integer ELSE v.duration_minutes END,
        coalesce(b->>'notes', v.notes),
        coalesce(b->>'type', v.type),
        v.series_id
      ) RETURNING id INTO v_new_id;

      INSERT INTO public.subtasks (
        user_id, task_id, title, done, duration_minutes, deadline_date, deadline_time, notes, position
      )
      SELECT v.user_id, v_new_id, s.title, false, s.duration_minutes,
             s.deadline_date + v_shift, s.deadline_time, s.notes, s.position
      FROM public.subtasks s WHERE s.task_id = v.id;
    END IF;
  ELSE
    UPDATE public.tasks SET
      list_id = v_list,
      title = coalesce(b->>'title', title),
      importance = coalesce(b->>'importance', importance),
      deadline_date = p_next_date,
      deadline_time = CASE WHEN b ? 'deadline_time' THEN (b->>'deadline_time')::time ELSE deadline_time END,
      duration_minutes = CASE WHEN b ? 'duration_minutes' THEN (b->>'duration_minutes')::integer ELSE duration_minutes END,
      notes = coalesce(b->>'notes', notes),
      type = coalesce(b->>'type', type),
      series_base = NULL
    WHERE id = v.id;

    UPDATE public.subtasks
    SET done = false, deadline_date = deadline_date + v_shift
    WHERE task_id = v.id;
  END IF;

  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.advance_recurring_task(uuid, text, date[], date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.advance_recurring_task(uuid, text, date[], date) TO authenticated, service_role;

-- Reminder settings
ALTER TABLE public.profiles
  ADD COLUMN time_zone text,
  ADD COLUMN digest_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN digest_hour smallint NOT NULL DEFAULT 7 CHECK (digest_hour BETWEEN 0 AND 23),
  ADD COLUMN digest_last_sent date,
  ADD COLUMN notifications_seen_at timestamptz NOT NULL DEFAULT now();
GRANT UPDATE (time_zone, digest_enabled, digest_hour, notifications_seen_at) ON public.profiles TO authenticated;
CREATE INDEX profiles_digest_idx ON public.profiles (digest_hour) WHERE digest_enabled;