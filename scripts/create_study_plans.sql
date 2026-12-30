-- Personalized study plans and their daily tasks.
CREATE TABLE IF NOT EXISTS public.study_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 30),
  focus_area text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  recommendation_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  starts_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_plan_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day_number integer NOT NULL CHECK (day_number >= 1),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  task_type text NOT NULL,
  action_path text NOT NULL,
  estimated_minutes integer NOT NULL CHECK (estimated_minutes > 0),
  status text NOT NULL DEFAULT 'upcoming'
    CHECK (status IN ('completed', 'active', 'upcoming')),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_study_plans_id_user_id
  ON public.study_plans(id, user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'study_plan_tasks_plan_user_fkey'
      AND conrelid = 'public.study_plan_tasks'::regclass
  ) THEN
    ALTER TABLE public.study_plan_tasks
      ADD CONSTRAINT study_plan_tasks_plan_user_fkey
      FOREIGN KEY (plan_id, user_id)
      REFERENCES public.study_plans(id, user_id)
      ON DELETE CASCADE;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_study_plans_user_created
  ON public.study_plans(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_study_plan_tasks_plan_day
  ON public.study_plan_tasks(plan_id, day_number);
CREATE INDEX IF NOT EXISTS idx_study_plan_tasks_user_status
  ON public.study_plan_tasks(user_id, status);

ALTER TABLE public.study_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_plan_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own study plans" ON public.study_plans;
CREATE POLICY "Users can manage own study plans"
  ON public.study_plans FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own study plan tasks" ON public.study_plan_tasks;
CREATE POLICY "Users can manage own study plan tasks"
  ON public.study_plan_tasks FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
