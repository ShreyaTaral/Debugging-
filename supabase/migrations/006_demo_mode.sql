-- ============================================================================
-- THE UPSIDE DOWN DEBUG — 006: Free Demo Mode
-- Run in Supabase SQL Editor after 005 (safe & idempotent).
--
-- What this adds:
--   1. participants.is_demo — marks participants who joined the free demo.
--      Demo participants play the REAL 3-stage flow with demo-seeded questions
--      but are excluded from real leaderboards, qualification, and exports.
--   2. Roll-number convention: demo participants get roll numbers prefixed
--      with 'DEMO-' (enforced client-side + guarded here for safety).
--   3. admin_wipe_demo() — one-click removal of every demo participant and
--      their submissions (demo_cleanup.sql also available for a full reset).
-- ============================================================================

ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_participants_demo
  ON public.participants (is_demo) WHERE is_demo = true;

-- Safety: a demo participant must always carry the DEMO- roll prefix
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'participants_demo_roll_prefix'
  ) THEN
    ALTER TABLE public.participants
      ADD CONSTRAINT participants_demo_roll_prefix
      CHECK (is_demo = false OR roll_number LIKE 'DEMO-%');
  END IF;
END $$;

-- One-click demo wipe: removes demo submissions + demo participants.
-- SECURITY DEFINER so the service role / admins can call it; guarded by is_admin().
CREATE OR REPLACE FUNCTION public.admin_wipe_demo()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  DELETE FROM public.submissions
  WHERE participant_id IN (SELECT id FROM public.participants WHERE is_demo = true);

  DELETE FROM public.participant_stage_state
  WHERE participant_id IN (SELECT id FROM public.participants WHERE is_demo = true);

  DELETE FROM public.tab_switch_logs
  WHERE participant_id IN (SELECT id FROM public.participants WHERE is_demo = true);

  GET DIAGNOSTICS v_count = ROW_COUNT;

  DELETE FROM public.participants WHERE is_demo = true;

  PERFORM public.log_admin_action(
    'demo_wiped',
    'participant',
    NULL,
    jsonb_build_object('rows', v_count)
  );

  RETURN v_count;
END;
$$;

-- Real leaderboard queries exclude demo participants by default:
-- (Callers should add `WHERE is_demo = false`; this helper view makes it easy.)
CREATE OR REPLACE VIEW public.leaderboard_participants AS
  SELECT *
  FROM public.participants
  WHERE is_demo = false;
