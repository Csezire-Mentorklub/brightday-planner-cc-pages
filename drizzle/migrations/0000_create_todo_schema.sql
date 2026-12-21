-- Profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'free',
  language text CHECK (language IN ('hu', 'en')),
  last_list_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (language, last_list_id) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT TO authenticated
  USING (id = (select auth.uid()));
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

CREATE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id) ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Lists
CREATE TABLE public.lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  color text NOT NULL DEFAULT 'violet',
  icon text NOT NULL DEFAULT 'list',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lists_user_position_idx ON public.lists (user_id, position);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lists TO authenticated;
GRANT ALL ON public.lists TO service_role;
ALTER TABLE public.lists ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own lists" ON public.lists FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Users insert own lists" ON public.lists FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users update own lists" ON public.lists FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users delete own lists" ON public.lists FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

-- Tasks
CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  list_id uuid NOT NULL REFERENCES public.lists(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  importance text NOT NULL DEFAULT 'medium' CHECK (importance IN ('high', 'medium', 'low')),
  deadline_date date,
  deadline_time time,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  notes text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT 'normal' CHECK (type IN ('normal', 'study')),
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_user_id_idx ON public.tasks (user_id);
CREATE INDEX tasks_list_id_idx ON public.tasks (list_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT ALL ON public.tasks TO service_role;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own tasks" ON public.tasks FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Users insert own tasks" ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid())
    AND list_id IN (SELECT id FROM public.lists WHERE user_id = (select auth.uid())));
CREATE POLICY "Users update own tasks" ON public.tasks FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid())
    AND list_id IN (SELECT id FROM public.lists WHERE user_id = (select auth.uid())));
CREATE POLICY "Users delete own tasks" ON public.tasks FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

-- Subtasks
CREATE TABLE public.subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  done boolean NOT NULL DEFAULT false,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  deadline_date date,
  deadline_time time,
  notes text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subtasks_user_id_idx ON public.subtasks (user_id);
CREATE INDEX subtasks_task_id_idx ON public.subtasks (task_id, position);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subtasks TO authenticated;
GRANT ALL ON public.subtasks TO service_role;
ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own subtasks" ON public.subtasks FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
CREATE POLICY "Users insert own subtasks" ON public.subtasks FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid())
    AND task_id IN (SELECT id FROM public.tasks WHERE user_id = (select auth.uid())));
CREATE POLICY "Users update own subtasks" ON public.subtasks FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid())
    AND task_id IN (SELECT id FROM public.tasks WHERE user_id = (select auth.uid())));
CREATE POLICY "Users delete own subtasks" ON public.subtasks FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));