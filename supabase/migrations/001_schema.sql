-- ============================================================================
-- THE UPSIDE DOWN DEBUG — 001: Database Schema
-- Run in Supabase SQL Editor (in order: 001 -> 002 -> 003)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. ADMINS
CREATE TABLE IF NOT EXISTS public.admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin')),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Pre-authorized admin invites (lets super_admin grant access before/without Edge Functions)
CREATE TABLE IF NOT EXISTS public.admin_invites (
  email text PRIMARY KEY,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin')),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. STAGES
CREATE TABLE IF NOT EXISTS public.stages (
  id smallint PRIMARY KEY CHECK (id IN (1, 2, 3)),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  tagline text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'paused', 'ended')),
  question_time_limit_seconds integer,
  total_time_limit_seconds integer,
  started_at timestamptz,
  paused_at timestamptz,
  paused_duration_seconds integer NOT NULL DEFAULT 0,
  ended_at timestamptz,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. COMPETITION STATE (Singleton row)
CREATE TABLE IF NOT EXISTS public.competition_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  event_title text NOT NULL DEFAULT 'The Upside Down Debug',
  current_stage_id smallint REFERENCES public.stages(id) ON DELETE SET NULL,
  registration_open boolean NOT NULL DEFAULT true,
  allow_tab_switch_warnings boolean NOT NULL DEFAULT true,
  max_tab_switches_warning integer NOT NULL DEFAULT 3,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. QUESTIONS (Safe public columns only — NEVER store answers or solutions here)
CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_id smallint NOT NULL REFERENCES public.stages(id) ON DELETE CASCADE,
  order_index integer NOT NULL,
  title text NOT NULL,
  prompt text NOT NULL,
  language text NOT NULL DEFAULT 'python' CHECK (language IN ('c', 'python', 'general')),
  code_snippet text,
  options jsonb,
  bug_count integer,
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard', 'nightmare')),
  marks numeric(10, 2) NOT NULL DEFAULT 10,
  time_limit_seconds integer,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_questions_stage_order
  ON public.questions (stage_id, order_index) WHERE is_active = true;

-- 5. QUESTION SECRETS (STRICTLY ADMIN-ONLY + SECURITY DEFINER RPCs)
CREATE TABLE IF NOT EXISTS public.question_secrets (
  question_id uuid PRIMARY KEY REFERENCES public.questions(id) ON DELETE CASCADE,
  correct_option_index integer,
  correct_solution text,
  explanation text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. PARTICIPANTS
CREATE TABLE IF NOT EXISTS public.participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  roll_number text UNIQUE NOT NULL,
  team_name text NOT NULL,
  active_session_token text,
  session_locked boolean NOT NULL DEFAULT true,
  recovery_pin_hash text,
  is_online boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  current_stage_id smallint REFERENCES public.stages(id) ON DELETE SET NULL,
  current_question_order integer NOT NULL DEFAULT 0,
  current_question_id uuid REFERENCES public.questions(id) ON DELETE SET NULL,
  qualified_stage_2 boolean NOT NULL DEFAULT false,
  qualified_stage_3 boolean NOT NULL DEFAULT false,
  is_disqualified boolean NOT NULL DEFAULT false,
  disqualification_reason text,
  tab_switches integer NOT NULL DEFAULT 0,
  stage1_score numeric(10, 2) NOT NULL DEFAULT 0,
  stage2_score numeric(10, 2) NOT NULL DEFAULT 0,
  stage3_score numeric(10, 2) NOT NULL DEFAULT 0,
  total_score numeric(10, 2) GENERATED ALWAYS AS (stage1_score + stage2_score + stage3_score) STORED,
  stage1_completed boolean NOT NULL DEFAULT false,
  stage2_submitted boolean NOT NULL DEFAULT false,
  stage3_submitted boolean NOT NULL DEFAULT false,
  stage1_time_taken_seconds integer NOT NULL DEFAULT 0,
  registered_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_participants_leaderboard
  ON public.participants (is_disqualified, total_score DESC, stage1_time_taken_seconds ASC);
CREATE INDEX IF NOT EXISTS idx_participants_online
  ON public.participants (is_online, last_seen_at DESC);

-- 7. PARTICIPANT STAGE STATE (Server-authoritative timer & progression)
CREATE TABLE IF NOT EXISTS public.participant_stage_state (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  stage_id smallint NOT NULL REFERENCES public.stages(id) ON DELETE CASCADE,
  current_question_id uuid REFERENCES public.questions(id) ON DELETE SET NULL,
  current_question_index integer NOT NULL DEFAULT 0,
  question_started_at timestamptz,
  stage_started_at timestamptz,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (participant_id, stage_id)
);

-- 8. SUBMISSIONS (Drafts, MCQ responses, Final coding submissions, Grading, Review locks)
CREATE TABLE IF NOT EXISTS public.submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  stage_id smallint NOT NULL REFERENCES public.stages(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_index integer,
  submitted_code text,
  language text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'auto_submitted', 'unanswered')),
  is_correct boolean,
  marks_awarded numeric(10, 2),
  reviewer_comment text,
  reviewed_by uuid REFERENCES public.admins(user_id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_claimed_by uuid REFERENCES public.admins(user_id) ON DELETE SET NULL,
  review_claimed_at timestamptz,
  time_taken_seconds integer,
  submitted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (participant_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_submissions_stage_status
  ON public.submissions (stage_id, status);
CREATE INDEX IF NOT EXISTS idx_submissions_participant
  ON public.submissions (participant_id, stage_id);

-- 9. TAB SWITCH & SECURITY LOGS
CREATE TABLE IF NOT EXISTS public.tab_switch_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  stage_id smallint REFERENCES public.stages(id) ON DELETE SET NULL,
  question_id uuid REFERENCES public.questions(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('visibility_hidden', 'window_blur', 'fullscreen_exit', 'duplicate_login_blocked')),
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tab_switch_participant
  ON public.tab_switch_logs (participant_id, created_at DESC);

-- 10. ADMIN ACTIONS AUDIT LOG
CREATE TABLE IF NOT EXISTS public.admin_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_email text,
  action text NOT NULL,
  target_type text,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_actions_created
  ON public.admin_actions (created_at DESC);

-- 11. REALTIME PUBLICATION
-- Enable Supabase Realtime for live dashboard, stage transitions, and leaderboard
ALTER TABLE public.stages REPLICA IDENTITY FULL;
ALTER TABLE public.competition_state REPLICA IDENTITY FULL;
ALTER TABLE public.participants REPLICA IDENTITY FULL;
ALTER TABLE public.submissions REPLICA IDENTITY FULL;
ALTER TABLE public.tab_switch_logs REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'stages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.stages;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'competition_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.competition_state;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.participants;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'submissions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.submissions;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tab_switch_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tab_switch_logs;
  END IF;
END $$;

-- 12. DEFAULT STAGES & COMPETITION STATE
INSERT INTO public.stages (id, code, name, tagline, description, status, question_time_limit_seconds, total_time_limit_seconds)
VALUES
  (1, 'mcq', 'The Flickering Signal', 'Trace the static before the frequency dies.', '10 rapid-fire debugging MCQs. 30 seconds each. No going back.', 'pending', 30, NULL),
  (2, 'small_errors', 'Cracks in the Lab', 'Seal the minor breaches before they spread.', 'Short C and Python programs with 1-2 hidden bugs. Fix them cleanly.', 'pending', NULL, 1200),
  (3, 'heavy_errors', 'Into the Upside Down', 'Deep corruption. Rebuild the logic to escape.', 'Longer C and Python programs with syntax, logic, and runtime failures.', 'pending', NULL, 2100)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.competition_state (id, event_title, current_stage_id, registration_open)
VALUES (1, 'The Upside Down Debug', NULL, true)
ON CONFLICT (id) DO NOTHING;
