-- Egy előfordulás eddig a saját ismétlési szabályhoz tartozott, de a task_id
-- mezője bármelyik felhasználó feladatára mutathatott. Mostantól csak üres
-- lehet, vagy a saját feladatra mutathat (az advance_recurring_task is így ír).
DROP POLICY "Users insert own occurrences" ON public.task_occurrences;
CREATE POLICY "Users insert own occurrences" ON public.task_occurrences FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())
    AND series_id IN (SELECT id FROM public.task_series WHERE user_id = (select auth.uid()))
    AND (task_id IS NULL OR task_id IN (SELECT id FROM public.tasks WHERE user_id = (select auth.uid())))
  );
