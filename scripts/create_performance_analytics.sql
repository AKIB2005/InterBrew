-- Historical, per-user performance records for the analytics dashboard.
CREATE TABLE IF NOT EXISTS public.performance_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL,
  result_type text NOT NULL CHECK (result_type IN ('readiness', 'scenario', 'interview', 'xp', 'challenge')),
  readiness_score integer NOT NULL DEFAULT 0 CHECK (readiness_score >= 0 AND readiness_score <= 100),
  accuracy numeric NOT NULL DEFAULT 0 CHECK (accuracy >= 0 AND accuracy <= 100),
  completion_percentage integer NOT NULL DEFAULT 0 CHECK (completion_percentage >= 0 AND completion_percentage <= 100),
  xp_earned integer NOT NULL DEFAULT 0 CHECK (xp_earned >= 0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_performance_results_user_recorded
  ON public.performance_results(user_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_performance_results_category_recorded
  ON public.performance_results(category, recorded_at DESC);

ALTER TABLE public.performance_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own performance results" ON public.performance_results;
CREATE POLICY "Users can view own performance results"
  ON public.performance_results FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own performance results" ON public.performance_results;
CREATE POLICY "Users can insert own performance results"
  ON public.performance_results FOR INSERT
  WITH CHECK (auth.uid() = user_id);
