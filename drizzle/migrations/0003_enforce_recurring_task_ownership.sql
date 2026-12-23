CREATE OR REPLACE FUNCTION public.advance_recurring_task(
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
    (SELECT l.id FROM public.lists l
     WHERE l.id = (b->>'list_id')::uuid
       AND l.user_id = v.user_id),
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

DROP POLICY "Users insert own tasks" ON public.tasks;
CREATE POLICY "Users insert own tasks" ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())
    AND list_id IN (SELECT id FROM public.lists WHERE user_id = (select auth.uid()))
    AND (
      series_id IS NULL
      OR series_id IN (SELECT id FROM public.task_series WHERE user_id = (select auth.uid()))
    )
  );

DROP POLICY "Users update own tasks" ON public.tasks;
CREATE POLICY "Users update own tasks" ON public.tasks FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (
    user_id = (select auth.uid())
    AND list_id IN (SELECT id FROM public.lists WHERE user_id = (select auth.uid()))
    AND (
      series_id IS NULL
      OR series_id IN (SELECT id FROM public.task_series WHERE user_id = (select auth.uid()))
    )
  );