CREATE TABLE IF NOT EXISTS public.scenario_adaptive_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  fixed_level text NOT NULL DEFAULT 'Medium'
    CHECK (fixed_level IN ('Easy', 'Medium', 'Hard')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scenario_mastery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL,
  mastery_level integer NOT NULL DEFAULT 0 CHECK (mastery_level BETWEEN 0 AND 100),
  difficulty text NOT NULL DEFAULT 'Medium'
    CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, category)
);

CREATE TABLE IF NOT EXISTS public.scenario_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scenario_id bigint,
  module_id integer,
  category text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
  correct boolean NOT NULL,
  response_time_ms integer NOT NULL DEFAULT 0 CHECK (response_time_ms >= 0),
  hints_used integer NOT NULL DEFAULT 0 CHECK (hints_used >= 0),
  retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scenario_attempts_user_category
  ON public.scenario_attempts(user_id, category, recorded_at DESC);

ALTER TABLE public.scenario_adaptive_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenario_mastery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenario_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage adaptive settings" ON public.scenario_adaptive_settings;
CREATE POLICY "Users manage adaptive settings"
  ON public.scenario_adaptive_settings FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage scenario mastery" ON public.scenario_mastery;
CREATE POLICY "Users manage scenario mastery"
  ON public.scenario_mastery FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage scenario attempts" ON public.scenario_attempts;
CREATE POLICY "Users manage scenario attempts"
  ON public.scenario_attempts FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
