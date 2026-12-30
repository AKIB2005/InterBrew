-- Add category and metrics columns to leaderboard table
ALTER TABLE public.leaderboard
ADD COLUMN IF NOT EXISTS category VARCHAR(50) DEFAULT 'XP',
ADD COLUMN IF NOT EXISTS streaks INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS badges INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS certificates INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS xp INTEGER DEFAULT 0;

-- Create index for faster filtering
CREATE INDEX IF NOT EXISTS idx_leaderboard_category_year_month 
ON public.leaderboard(category, year, month, total_score DESC);

-- Drop old view if it exists
DROP VIEW IF EXISTS public.leaderboard_view CASCADE;

-- Leaderboard visibility policy:
-- 1. The leaderboard is public to browser roles (anon and authenticated).
-- 2. Only aggregate ranking fields and public profile display names are exposed.
-- 3. Account emails and private profile fields must never be selected here.
-- 4. The view is read-only; leaderboard writes continue to use public.leaderboard.
CREATE VIEW public.leaderboard_view
WITH (security_invoker = false, security_barrier = true)
AS
SELECT
  l.id,
  l.user_id,
  COALESCE(NULLIF(BTRIM(p.full_name), ''), 'Anonymous Architect')::text AS user_name,
  'Independent'::text as company,
  l.category,
  l.total_score as score,
  l.challenges_completed as challenges,
  l.accuracy,
  l.streaks,
  l.badges,
  l.certificates,
  l.xp,
  l.month,
  l.year,
  l.recorded_at,
  CASE 
    WHEN l.category = 'Streaks' THEN RANK() OVER (
      PARTITION BY l.category, l.month, l.year 
      ORDER BY l.streaks DESC NULLS LAST
    )
    WHEN l.category = 'Badges' THEN RANK() OVER (
      PARTITION BY l.category, l.month, l.year 
      ORDER BY l.badges DESC NULLS LAST
    )
    WHEN l.category = 'Certificates' THEN RANK() OVER (
      PARTITION BY l.category, l.month, l.year 
      ORDER BY l.certificates DESC NULLS LAST
    )
    ELSE RANK() OVER (
      PARTITION BY l.category, l.month, l.year 
      ORDER BY l.xp DESC NULLS LAST
    )
  END as rank
FROM
  public.leaderboard l
  LEFT JOIN public.profiles p ON p.id = l.user_id;

-- Public leaderboard reads are intentional. Keep the view write-inaccessible.
REVOKE ALL ON TABLE public.leaderboard_view FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.leaderboard_view TO anon, authenticated;
