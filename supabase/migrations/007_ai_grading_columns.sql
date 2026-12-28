-- ============================================================================
-- THE UPSIDE DOWN DEBUG — 007: AI Grading Result Columns
-- Run in Supabase SQL Editor after 006 (safe & idempotent).
--
-- The ai-grade-submissions Edge Function already returns efficiency /
-- remaining_errors / confidence, but previously only embedded them inside
-- reviewer_comment text. Persisting them as columns lets the leaderboard
-- rank by AI-judged logic efficiency:
--
--   rank = total_score DESC -> ai_efficiency tier -> time ASC
--
-- GRADING POLICY (unchanged, enforced in the Edge Function system prompt):
--   Judge ONLY on logic correctness, bugs fixed, time/space efficiency, and
--   edge-case safety. NEVER on spacing, tabs, blank lines, or formatting.
-- ============================================================================

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS ai_efficiency text
    CHECK (ai_efficiency IS NULL OR ai_efficiency IN ('optimal', 'acceptable', 'inefficient'));

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS ai_remaining_errors integer;

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS ai_confidence text
    CHECK (ai_confidence IS NULL OR ai_confidence IN ('high', 'medium', 'low'));

CREATE INDEX IF NOT EXISTS idx_submissions_ai_efficiency
  ON public.submissions (ai_efficiency) WHERE ai_efficiency IS NOT NULL;

-- Average AI efficiency tier per participant (null when no AI-graded subs).
-- Used by leaderboard tie-breaking: 3 = optimal, 2 = acceptable, 1 = inefficient.
CREATE OR REPLACE FUNCTION public.participant_ai_efficiency_score(p_participant_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE ai_efficiency
           WHEN 'optimal' THEN 3.0
           WHEN 'acceptable' THEN 2.0
           WHEN 'inefficient' THEN 1.0
         END
  FROM public.submissions
  WHERE participant_id = p_participant_id
    AND ai_efficiency IS NOT NULL
  ORDER BY CASE ai_efficiency
             WHEN 'optimal' THEN 3.0
             WHEN 'acceptable' THEN 2.0
             WHEN 'inefficient' THEN 1.0
           END DESC
  LIMIT 1;
$$;
