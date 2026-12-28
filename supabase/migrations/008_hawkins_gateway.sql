-- ============================================================================
-- HAWKINS GATEWAY — 008: Debugging- game state on Supabase
-- Run in Supabase SQL Editor after 007 (safe & idempotent).
--
-- Moves the Express JSON-file store (participants.json / event.json /
-- results.json) into Postgres so participant progress, answers, and published
-- results survive server crashes, restarts, and device relogins.
--
-- Design:
--   * participants gains the Debugging- state-machine columns
--     (screen / level / question_index / deadline …) alongside the existing
--     upside-down columns — both apps can share one database.
--   * app_code separates rows written by this gateway ('hawkins') from the
--     upside-down app ('udd'), so reset/wipe never touches the other app.
--   * questions gains ext_id / qtype / error_line so questions.json imports
--     cleanly and submissions.question_id (FK) works for AI grading.
--   * hawkins_event_control replaces event.json (lobby release switch).
--   * hawkins_results replaces results.json (published leaderboard payload).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. PARTICIPANTS: Debugging- state machine columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS app_code text NOT NULL DEFAULT 'udd',
  ADD COLUMN IF NOT EXISTS screen text NOT NULL DEFAULT 'lobby',
  ADD COLUMN IF NOT EXISTS level smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS question_index integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS began_at timestamptz,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'participants_screen_check'
  ) THEN
    ALTER TABLE public.participants
      ADD CONSTRAINT participants_screen_check
      CHECK (screen IN ('lobby', 'ready', 'quiz', 'submitted'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_participants_app
  ON public.participants (app_code, is_demo);

CREATE INDEX IF NOT EXISTS idx_participants_session
  ON public.participants (app_code, active_session_token);

-- ---------------------------------------------------------------------------
-- 2. QUESTIONS: legacy id + type + error line + app separation
-- ---------------------------------------------------------------------------
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS ext_id text,
  ADD COLUMN IF NOT EXISTS qtype text
    CHECK (qtype IS NULL OR qtype IN ('mcq', 'shortcode', 'longcode')),
  ADD COLUMN IF NOT EXISTS error_line integer,
  ADD COLUMN IF NOT EXISTS set_code text NOT NULL DEFAULT 'udd';

-- Hawkins questions are HTML / Java / Python — widen the original
-- upside-down language CHECK (c/python/general) without breaking it.
ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_language_check;
ALTER TABLE public.questions
  ADD CONSTRAINT questions_language_check
  CHECK (lower(language) IN ('c', 'cpp', 'python', 'java', 'html', 'css', 'javascript', 'general'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_questions_ext_id
  ON public.questions (ext_id) WHERE ext_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_questions_set
  ON public.questions (set_code, stage_id, order_index);

-- ---------------------------------------------------------------------------
-- 3. EVENT CONTROL (replaces server/data/event.json)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hawkins_event_control (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  started boolean NOT NULL DEFAULT false,
  started_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.hawkins_event_control (id) VALUES (true)
  ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.hawkins_event_control ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hawkins_event_read ON public.hawkins_event_control;
CREATE POLICY hawkins_event_read ON public.hawkins_event_control
  FOR SELECT USING (true);

-- ---------------------------------------------------------------------------
-- 4. PUBLISHED RESULTS (replaces server/data/results.json)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hawkins_results (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.hawkins_results (id) VALUES (true)
  ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.hawkins_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hawkins_results_read ON public.hawkins_results;
CREATE POLICY hawkins_results_read ON public.hawkins_results
  FOR SELECT USING (true);

-- ---------------------------------------------------------------------------
-- 5. Submissions wired for Hawkins answers
--    (submissions.question_id FK already exists; answers store the participant's
--     per-question attempt exactly once via UNIQUE(participant_id, question_id))
-- ---------------------------------------------------------------------------
-- Map an answer's legacy question ext_id -> uuid (used by the gateway).
CREATE OR REPLACE FUNCTION public.hawkins_question_id(p_ext_id text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.questions WHERE ext_id = p_ext_id LIMIT 1;
$$;
