-- ============================================================================
-- THE UPSIDE DOWN DEBUG — 002: Row Level Security & Server-Validated RPCs
-- ============================================================================

-- Helper functions
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admins
    WHERE user_id = auth.uid() AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admins
    WHERE user_id = auth.uid() AND is_active = true AND role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_action text,
  p_target_type text DEFAULT NULL,
  p_target_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT email INTO v_email FROM public.admins WHERE user_id = auth.uid();
  INSERT INTO public.admin_actions (admin_user_id, admin_email, action, target_type, target_id, metadata)
  VALUES (auth.uid(), v_email, p_action, p_target_type, p_target_id, COALESCE(p_metadata, '{}'::jsonb));
END;
$$;

-- Enable RLS on EVERY table
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participant_stage_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tab_switch_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_actions ENABLE ROW LEVEL SECURITY;

-- Drop existing policies safely if re-running
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN (
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'admins', 'admin_invites', 'stages', 'competition_state',
        'questions', 'question_secrets', 'participants',
        'participant_stage_state', 'submissions', 'tab_switch_logs', 'admin_actions'
      )
  ) LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- ADMINS policies
CREATE POLICY admins_select_own_or_admin ON public.admins
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY admins_manage_super ON public.admins
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- ADMIN INVITES policies
CREATE POLICY admin_invites_super_all ON public.admin_invites
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- STAGES policies (everyone can read stage names/status; only admins modify)
CREATE POLICY stages_read_all ON public.stages
  FOR SELECT USING (true);
CREATE POLICY stages_admin_write ON public.stages
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- COMPETITION STATE policies
CREATE POLICY competition_state_read_all ON public.competition_state
  FOR SELECT USING (true);
CREATE POLICY competition_state_admin_write ON public.competition_state
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- QUESTIONS policies (safe public table; participants can only read active questions for active/paused/ended stages; admins read/write all)
CREATE POLICY questions_admin_all ON public.questions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY questions_participant_read ON public.questions
  FOR SELECT USING (
    auth.uid() IS NOT NULL
    AND is_active = true
    AND EXISTS (
      SELECT 1 FROM public.stages s
      WHERE s.id = questions.stage_id AND s.status IN ('active', 'paused')
    )
    AND EXISTS (
      SELECT 1 FROM public.participants p
      WHERE p.auth_user_id = auth.uid()
        AND NOT p.is_disqualified
        AND (
          questions.stage_id = 1
          OR (questions.stage_id = 2 AND p.qualified_stage_2)
          OR (questions.stage_id = 3 AND p.qualified_stage_3)
        )
    )
  );

-- QUESTION SECRETS policies — ZERO participant access!
CREATE POLICY question_secrets_admin_only ON public.question_secrets
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- PARTICIPANTS policies
-- Admins see all; participants see ONLY their own row directly (protects other students' details & session tokens)
CREATE POLICY participants_admin_all ON public.participants
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY participants_select_self ON public.participants
  FOR SELECT USING (auth.uid() = auth_user_id);

-- PARTICIPANT STAGE STATE policies (managed via SECURITY DEFINER RPCs; read own or admin)
CREATE POLICY pss_admin_all ON public.participant_stage_state
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY pss_select_self ON public.participant_stage_state
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.participants p
      WHERE p.id = participant_stage_state.participant_id AND p.auth_user_id = auth.uid()
    )
  );

-- SUBMISSIONS policies — ADMIN ONLY direct access!
-- Participants read/write exclusively via safe SECURITY DEFINER RPCs so is_correct / grading internals never leak.
CREATE POLICY submissions_admin_all ON public.submissions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- TAB SWITCH LOGS policies — admins read; inserts happen via RPC
CREATE POLICY tab_switch_admin_read ON public.tab_switch_logs
  FOR SELECT USING (public.is_admin());
CREATE POLICY tab_switch_admin_delete ON public.tab_switch_logs
  FOR DELETE USING (public.is_admin());

-- ADMIN ACTIONS policies — admins read only
CREATE POLICY admin_actions_admin_read ON public.admin_actions
  FOR SELECT USING (public.is_admin());

-- ============================================================================
-- HELPER: Server-side remaining seconds for a Stage 2/3 coding stage
-- ============================================================================
CREATE OR REPLACE FUNCTION public.compute_stage_remaining_seconds(p_stage_id smallint)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stage public.stages%ROWTYPE;
  v_ref_time timestamptz;
  v_elapsed numeric;
BEGIN
  SELECT * INTO v_stage FROM public.stages WHERE id = p_stage_id;
  IF NOT FOUND OR v_stage.total_time_limit_seconds IS NULL THEN
    RETURN 0;
  END IF;
  IF v_stage.started_at IS NULL THEN
    RETURN v_stage.total_time_limit_seconds;
  END IF;
  IF v_stage.status = 'ended' THEN
    RETURN 0;
  END IF;
  v_ref_time := COALESCE(v_stage.paused_at, now());
  v_elapsed := EXTRACT(EPOCH FROM (v_ref_time - v_stage.started_at)) - v_stage.paused_duration_seconds;
  RETURN GREATEST(0, v_stage.total_time_limit_seconds - FLOOR(v_elapsed)::integer);
END;
$$;

-- ============================================================================
-- PARTICIPANT RPCs
-- ============================================================================

-- Register or reject duplicate login
CREATE OR REPLACE FUNCTION public.register_participant(
  p_name text,
  p_roll_number text,
  p_team_name text,
  p_session_token text,
  p_pin text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_roll text := upper(trim(COALESCE(p_roll_number, '')));
  v_name text := trim(COALESCE(p_name, ''));
  v_team text := trim(COALESCE(p_team_name, ''));
  v_existing public.participants%ROWTYPE;
  v_comp public.competition_state%ROWTYPE;
  v_created public.participants%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication session required. Please enable Anonymous Sign-Ins in Supabase Auth.';
  END IF;
  IF length(v_name) < 2 OR length(v_roll) < 2 OR length(v_team) < 2 THEN
    RAISE EXCEPTION 'Name, roll number, and team name must each be at least 2 characters.';
  END IF;
  IF length(COALESCE(p_session_token, '')) < 16 THEN
    RAISE EXCEPTION 'Invalid session token.';
  END IF;

  SELECT * INTO v_comp FROM public.competition_state WHERE id = 1;
  SELECT * INTO v_existing FROM public.participants WHERE roll_number = v_roll;

  IF FOUND THEN
    -- Allow resuming ONLY if same session token & same auth user (e.g., refresh) OR session was released by admin
    IF v_existing.session_locked AND v_existing.active_session_token IS NOT NULL
       AND v_existing.active_session_token <> p_session_token THEN
      INSERT INTO public.tab_switch_logs (participant_id, stage_id, event_type, details)
      VALUES (v_existing.id, v_existing.current_stage_id, 'duplicate_login_blocked',
              'Blocked duplicate login attempt for roll number ' || v_roll);
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'DUPLICATE_LOGIN',
        'message', 'This roll number is already active on another device or browser. Ask an admin to release your session if you switched computers.'
      );
    END IF;

    -- If admin released session (session_locked = false), allow re-login (check recovery PIN if one was set)
    IF NOT v_existing.session_locked AND v_existing.recovery_pin_hash IS NOT NULL THEN
      IF p_pin IS NULL OR v_existing.recovery_pin_hash <> crypt(p_pin, v_existing.recovery_pin_hash) THEN
        RETURN jsonb_build_object(
          'ok', false,
          'error', 'INVALID_PIN',
          'message', 'Incorrect recovery PIN for this roll number.'
        );
      END IF;
    END IF;

    -- Check if another participant already owns this auth_user_id
    IF v_existing.auth_user_id IS DISTINCT FROM v_uid THEN
      UPDATE public.participants SET auth_user_id = NULL WHERE auth_user_id = v_uid AND id <> v_existing.id;
    END IF;

    UPDATE public.participants
    SET auth_user_id = v_uid,
        active_session_token = p_session_token,
        session_locked = true,
        is_online = true,
        last_seen_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_created;

    RETURN jsonb_build_object(
      'ok', true,
      'resumed', true,
      'participant', jsonb_build_object(
        'id', v_created.id,
        'name', v_created.name,
        'roll_number', v_created.roll_number,
        'team_name', v_created.team_name,
        'qualified_stage_2', v_created.qualified_stage_2,
        'qualified_stage_3', v_created.qualified_stage_3,
        'is_disqualified', v_created.is_disqualified,
        'disqualification_reason', v_created.disqualification_reason,
        'tab_switches', v_created.tab_switches,
        'stage1_completed', v_created.stage1_completed,
        'stage2_submitted', v_created.stage2_submitted,
        'stage3_submitted', v_created.stage3_submitted,
        'current_stage_id', v_created.current_stage_id
      )
    );
  END IF;

  -- New participant registration
  IF NOT COALESCE(v_comp.registration_open, true) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'REGISTRATION_CLOSED',
      'message', 'Registration is currently closed by the admins.'
    );
  END IF;

  -- Detach any previous anonymous record bound to this same auth_user_id (if user re-registered after release)
  UPDATE public.participants SET auth_user_id = NULL WHERE auth_user_id = v_uid;

  INSERT INTO public.participants (
    auth_user_id, name, roll_number, team_name,
    active_session_token, session_locked,
    recovery_pin_hash, is_online, last_seen_at
  )
  VALUES (
    v_uid, v_name, v_roll, v_team,
    p_session_token, true,
    CASE WHEN length(trim(COALESCE(p_pin, ''))) > 0 THEN crypt(trim(p_pin), gen_salt('bf')) ELSE NULL END,
    true, now()
  )
  RETURNING * INTO v_created;

  RETURN jsonb_build_object(
    'ok', true,
    'resumed', false,
    'participant', jsonb_build_object(
      'id', v_created.id,
      'name', v_created.name,
      'roll_number', v_created.roll_number,
      'team_name', v_created.team_name,
      'qualified_stage_2', v_created.qualified_stage_2,
      'qualified_stage_3', v_created.qualified_stage_3,
      'is_disqualified', v_created.is_disqualified,
      'disqualification_reason', v_created.disqualification_reason,
      'tab_switches', v_created.tab_switches,
      'stage1_completed', v_created.stage1_completed,
      'stage2_submitted', v_created.stage2_submitted,
      'stage3_submitted', v_created.stage3_submitted,
      'current_stage_id', v_created.current_stage_id
    )
  );
END;
$$;

-- Resume participant after page refresh
CREATE OR REPLACE FUNCTION public.resume_participant(p_session_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_AUTH');
  END IF;

  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid();

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_REGISTERED');
  END IF;

  IF v_p.active_session_token IS NOT NULL AND v_p.active_session_token <> p_session_token THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'SESSION_MISMATCH',
      'message', 'Session has been opened elsewhere or reset by an admin.'
    );
  END IF;

  UPDATE public.participants
  SET is_online = true, last_seen_at = now()
  WHERE id = v_p.id;

  RETURN jsonb_build_object(
    'ok', true,
    'participant', jsonb_build_object(
      'id', v_p.id,
      'name', v_p.name,
      'roll_number', v_p.roll_number,
      'team_name', v_p.team_name,
      'qualified_stage_2', v_p.qualified_stage_2,
      'qualified_stage_3', v_p.qualified_stage_3,
      'is_disqualified', v_p.is_disqualified,
      'disqualification_reason', v_p.disqualification_reason,
      'tab_switches', v_p.tab_switches,
      'stage1_completed', v_p.stage1_completed,
      'stage2_submitted', v_p.stage2_submitted,
      'stage3_submitted', v_p.stage3_submitted,
      'current_stage_id', v_p.current_stage_id
    )
  );
END;
$$;

-- Heartbeat for online tracking
CREATE OR REPLACE FUNCTION public.heartbeat_participant(
  p_session_token text,
  p_stage_id smallint DEFAULT NULL,
  p_question_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.participants
  SET is_online = true,
      last_seen_at = now(),
      current_stage_id = COALESCE(p_stage_id, current_stage_id),
      current_question_id = COALESCE(p_question_id, current_question_id)
  WHERE auth_user_id = auth.uid()
    AND active_session_token = p_session_token;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- Mark participant offline (used on explicit sign out)
CREATE OR REPLACE FUNCTION public.set_participant_offline(p_session_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.participants
  SET is_online = false,
      last_seen_at = now(),
      session_locked = false,
      active_session_token = NULL
  WHERE auth_user_id = auth.uid()
    AND active_session_token = p_session_token;
END;
$$;

-- Log tab switch / anti-cheat event
CREATE OR REPLACE FUNCTION public.log_tab_switch(
  p_session_token text,
  p_stage_id smallint DEFAULT NULL,
  p_question_id uuid DEFAULT NULL,
  p_event_type text DEFAULT 'visibility_hidden',
  p_details text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_new_count integer;
  v_recent_count integer;
BEGIN
  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid() AND active_session_token = p_session_token;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Server-side debounce: ignore duplicate blur/visibility events within 1.5 seconds
  SELECT count(*) INTO v_recent_count
  FROM public.tab_switch_logs
  WHERE participant_id = v_p.id
    AND created_at > now() - interval '1500 milliseconds';

  IF v_recent_count > 0 THEN
    RETURN v_p.tab_switches;
  END IF;

  INSERT INTO public.tab_switch_logs (participant_id, stage_id, question_id, event_type, details)
  VALUES (v_p.id, p_stage_id, p_question_id, p_event_type, p_details);

  UPDATE public.participants
  SET tab_switches = tab_switches + 1,
      last_seen_at = now()
  WHERE id = v_p.id
  RETURNING tab_switches INTO v_new_count;

  RETURN v_new_count;
END;
$$;

-- Server-authoritative Stage 1 MCQ state machine (auto-advances expired questions!)
CREATE OR REPLACE FUNCTION public.get_stage1_state(p_session_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_stage public.stages%ROWTYPE;
  v_state public.participant_stage_state%ROWTYPE;
  v_q_ids uuid[];
  v_total_q integer;
  v_q public.questions%ROWTYPE;
  v_q_duration integer;
  v_ref_time timestamptz;
  v_elapsed integer;
  v_remaining integer;
  v_loop_guard integer := 0;
BEGIN
  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid() AND active_session_token = p_session_token;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SESSION');
  END IF;
  IF v_p.is_disqualified THEN
    RETURN jsonb_build_object('ok', false, 'error', 'DISQUALIFIED');
  END IF;

  SELECT * INTO v_stage FROM public.stages WHERE id = 1;
  SELECT array_agg(id ORDER BY order_index, created_at) INTO v_q_ids
  FROM public.questions
  WHERE stage_id = 1 AND is_active = true;
  v_total_q := COALESCE(array_length(v_q_ids, 1), 0);

  IF v_total_q = 0 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'stage_status', v_stage.status,
      'total_questions', 0,
      'completed', false,
      'question', NULL,
      'remaining_seconds', 0
    );
  END IF;

  -- Initialize participant_stage_state on first entry when stage is active
  SELECT * INTO v_state
  FROM public.participant_stage_state
  WHERE participant_id = v_p.id AND stage_id = 1;

  IF NOT FOUND AND v_stage.status = 'active' THEN
    INSERT INTO public.participant_stage_state (
      participant_id, stage_id, current_question_id,
      current_question_index, question_started_at, stage_started_at
    )
    VALUES (v_p.id, 1, v_q_ids[1], 0, now(), now())
    RETURNING * INTO v_state;

    UPDATE public.participants
    SET current_stage_id = 1, current_question_id = v_q_ids[1], current_question_order = 1
    WHERE id = v_p.id;
  ELSIF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'stage_status', v_stage.status,
      'total_questions', v_total_q,
      'current_index', 0,
      'completed', v_p.stage1_completed,
      'question', NULL,
      'remaining_seconds', COALESCE(v_stage.question_time_limit_seconds, 30)
    );
  END IF;

  IF v_state.is_completed OR v_p.stage1_completed OR v_stage.status = 'ended' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'stage_status', v_stage.status,
      'total_questions', v_total_q,
      'current_index', v_total_q,
      'completed', true,
      'question', NULL,
      'remaining_seconds', 0,
      'answered_count', (
        SELECT count(*) FROM public.submissions
        WHERE participant_id = v_p.id AND stage_id = 1 AND status = 'submitted'
      )
    );
  END IF;

  -- Advance past any questions whose server-side timer has already expired
  v_ref_time := COALESCE(v_stage.paused_at, now());
  WHILE v_loop_guard < v_total_q + 2 LOOP
    v_loop_guard := v_loop_guard + 1;

    IF v_state.current_question_index >= v_total_q THEN
      UPDATE public.participant_stage_state
      SET is_completed = true, completed_at = now(), updated_at = now()
      WHERE id = v_state.id
      RETURNING * INTO v_state;

      UPDATE public.participants
      SET stage1_completed = true, current_question_id = NULL
      WHERE id = v_p.id;

      RETURN jsonb_build_object(
        'ok', true,
        'stage_status', v_stage.status,
        'total_questions', v_total_q,
        'current_index', v_total_q,
        'completed', true,
        'question', NULL,
        'remaining_seconds', 0,
        'answered_count', (
          SELECT count(*) FROM public.submissions
          WHERE participant_id = v_p.id AND stage_id = 1 AND status = 'submitted'
        )
      );
    END IF;

    SELECT * INTO v_q FROM public.questions WHERE id = v_q_ids[v_state.current_question_index + 1];
    v_q_duration := COALESCE(v_q.time_limit_seconds, v_stage.question_time_limit_seconds, 30);

    IF v_state.question_started_at IS NULL THEN
      UPDATE public.participant_stage_state
      SET question_started_at = now(), current_question_id = v_q.id
      WHERE id = v_state.id
      RETURNING * INTO v_state;
    END IF;

    v_elapsed := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_ref_time - v_state.question_started_at)))::integer);
    v_remaining := v_q_duration - v_elapsed;

    -- If active and expired, mark unanswered and advance automatically!
    IF v_remaining <= 0 AND v_stage.status = 'active' THEN
      INSERT INTO public.submissions (
        participant_id, stage_id, question_id,
        selected_option_index, status, is_correct, marks_awarded,
        time_taken_seconds, submitted_at
      )
      VALUES (v_p.id, 1, v_q.id, NULL, 'unanswered', false, 0, v_q_duration, now())
      ON CONFLICT (participant_id, question_id) DO NOTHING;

      UPDATE public.participants
      SET stage1_time_taken_seconds = stage1_time_taken_seconds + v_q_duration
      WHERE id = v_p.id;

      IF v_state.current_question_index + 1 >= v_total_q THEN
        UPDATE public.participant_stage_state
        SET current_question_index = v_total_q,
            current_question_id = NULL,
            is_completed = true,
            completed_at = now(),
            updated_at = now()
        WHERE id = v_state.id
        RETURNING * INTO v_state;
      ELSE
        UPDATE public.participant_stage_state
        SET current_question_index = v_state.current_question_index + 1,
            current_question_id = v_q_ids[v_state.current_question_index + 2],
            -- Advance start timestamp cleanly to preserve exact elapsed flow
            question_started_at = now(),
            updated_at = now()
        WHERE id = v_state.id
        RETURNING * INTO v_state;

        UPDATE public.participants
        SET current_question_id = v_state.current_question_id,
            current_question_order = v_state.current_question_index + 1
        WHERE id = v_p.id;
      END IF;
    ELSE
      EXIT;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'stage_status', v_stage.status,
    'total_questions', v_total_q,
    'current_index', v_state.current_question_index,
    'completed', false,
    'duration_seconds', v_q_duration,
    'remaining_seconds', GREATEST(0, v_remaining),
    'server_time', now(),
    'question', jsonb_build_object(
      'id', v_q.id,
      'order_index', v_q.order_index,
      'title', v_q.title,
      'prompt', v_q.prompt,
      'language', v_q.language,
      'code_snippet', v_q.code_snippet,
      'options', v_q.options,
      'difficulty', v_q.difficulty,
      'marks', v_q.marks
    )
  );
END;
$$;

-- Submit a Stage 1 MCQ answer (server-validated & auto-scored!)
CREATE OR REPLACE FUNCTION public.submit_stage1_answer(
  p_session_token text,
  p_question_id uuid,
  p_selected_option_index integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_stage public.stages%ROWTYPE;
  v_state public.participant_stage_state%ROWTYPE;
  v_q public.questions%ROWTYPE;
  v_secret public.question_secrets%ROWTYPE;
  v_q_ids uuid[];
  v_total_q integer;
  v_q_duration integer;
  v_elapsed integer;
  v_is_correct boolean := false;
  v_marks numeric(10, 2) := 0;
  v_status text := 'submitted';
BEGIN
  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid() AND active_session_token = p_session_token;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SESSION');
  END IF;
  IF v_p.is_disqualified THEN
    RETURN jsonb_build_object('ok', false, 'error', 'DISQUALIFIED');
  END IF;

  SELECT * INTO v_stage FROM public.stages WHERE id = 1;
  IF v_stage.status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'STAGE_NOT_ACTIVE');
  END IF;

  SELECT * INTO v_state
  FROM public.participant_stage_state
  WHERE participant_id = v_p.id AND stage_id = 1
  FOR UPDATE;

  IF NOT FOUND OR v_state.is_completed THEN
    RETURN public.get_stage1_state(p_session_token);
  END IF;

  IF v_state.current_question_id <> p_question_id THEN
    -- Already moved on (double click or timeout race) — return current authoritative state
    RETURN public.get_stage1_state(p_session_token);
  END IF;

  SELECT * INTO v_q FROM public.questions WHERE id = p_question_id;
  SELECT * INTO v_secret FROM public.question_secrets WHERE question_id = p_question_id;
  v_q_duration := COALESCE(v_q.time_limit_seconds, v_stage.question_time_limit_seconds, 30);
  v_elapsed := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (now() - COALESCE(v_state.question_started_at, now()))))::integer);

  -- Strict server-side timer check (2s grace for network latency)
  IF p_selected_option_index IS NULL OR v_elapsed > v_q_duration + 2 THEN
    v_status := 'unanswered';
    v_is_correct := false;
    v_marks := 0;
  ELSE
    v_status := 'submitted';
    v_is_correct := (v_secret.correct_option_index IS NOT NULL AND p_selected_option_index = v_secret.correct_option_index);
    v_marks := CASE WHEN v_is_correct THEN v_q.marks ELSE 0 END;
  END IF;

  INSERT INTO public.submissions (
    participant_id, stage_id, question_id,
    selected_option_index, status, is_correct, marks_awarded,
    time_taken_seconds, submitted_at, updated_at
  )
  VALUES (
    v_p.id, 1, p_question_id,
    CASE WHEN v_status = 'submitted' THEN p_selected_option_index ELSE NULL END,
    v_status, v_is_correct, v_marks,
    LEAST(v_q_duration, v_elapsed), now(), now()
  )
  ON CONFLICT (participant_id, question_id) DO NOTHING;

  -- Recompute Stage 1 score authoritatively from submissions
  UPDATE public.participants
  SET stage1_score = COALESCE((
        SELECT sum(COALESCE(marks_awarded, 0)) FROM public.submissions
        WHERE participant_id = v_p.id AND stage_id = 1
      ), 0),
      stage1_time_taken_seconds = stage1_time_taken_seconds + LEAST(v_q_duration, v_elapsed)
  WHERE id = v_p.id;

  -- Advance to next question
  SELECT array_agg(id ORDER BY order_index, created_at) INTO v_q_ids
  FROM public.questions
  WHERE stage_id = 1 AND is_active = true;
  v_total_q := COALESCE(array_length(v_q_ids, 1), 0);

  IF v_state.current_question_index + 1 >= v_total_q THEN
    UPDATE public.participant_stage_state
    SET current_question_index = v_total_q,
        current_question_id = NULL,
        is_completed = true,
        completed_at = now(),
        updated_at = now()
    WHERE id = v_state.id;

    UPDATE public.participants
    SET stage1_completed = true, current_question_id = NULL
    WHERE id = v_p.id;
  ELSE
    UPDATE public.participant_stage_state
    SET current_question_index = v_state.current_question_index + 1,
        current_question_id = v_q_ids[v_state.current_question_index + 2],
        question_started_at = now(),
        updated_at = now()
    WHERE id = v_state.id;

    UPDATE public.participants
    SET current_question_id = v_q_ids[v_state.current_question_index + 2],
        current_question_order = v_state.current_question_index + 2
    WHERE id = v_p.id;
  END IF;

  RETURN public.get_stage1_state(p_session_token);
END;
$$;

-- Get Stage 2 or Stage 3 coding state (SAFE — never sends solutions or explanations!)
CREATE OR REPLACE FUNCTION public.get_coding_stage_state(
  p_stage_id smallint,
  p_session_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_stage public.stages%ROWTYPE;
  v_remaining integer;
  v_submitted boolean;
  v_questions jsonb;
  v_drafts jsonb;
BEGIN
  IF p_stage_id NOT IN (2, 3) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_STAGE');
  END IF;

  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid() AND active_session_token = p_session_token;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SESSION');
  END IF;
  IF v_p.is_disqualified THEN
    RETURN jsonb_build_object('ok', false, 'error', 'DISQUALIFIED');
  END IF;
  IF (p_stage_id = 2 AND NOT v_p.qualified_stage_2) OR (p_stage_id = 3 AND NOT v_p.qualified_stage_3) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_QUALIFIED');
  END IF;

  SELECT * INTO v_stage FROM public.stages WHERE id = p_stage_id;
  v_remaining := public.compute_stage_remaining_seconds(p_stage_id);
  v_submitted := CASE WHEN p_stage_id = 2 THEN v_p.stage2_submitted ELSE v_p.stage3_submitted END;

  -- If timer hit zero and stage was active, auto-finalize this participant's drafts!
  IF v_remaining = 0 AND v_stage.status IN ('active', 'ended') AND NOT v_submitted AND v_stage.started_at IS NOT NULL THEN
    UPDATE public.submissions
    SET status = 'auto_submitted',
        submitted_at = COALESCE(submitted_at, now()),
        updated_at = now()
    WHERE participant_id = v_p.id AND stage_id = p_stage_id AND status = 'draft';

    IF p_stage_id = 2 THEN
      UPDATE public.participants SET stage2_submitted = true WHERE id = v_p.id;
    ELSE
      UPDATE public.participants SET stage3_submitted = true WHERE id = v_p.id;
    END IF;
    v_submitted := true;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'order_index', q.order_index,
      'title', q.title,
      'prompt', q.prompt,
      'language', q.language,
      'code_snippet', q.code_snippet,
      'bug_count', q.bug_count,
      'difficulty', q.difficulty,
      'marks', q.marks
    ) ORDER BY q.order_index, q.created_at
  ), '[]'::jsonb) INTO v_questions
  FROM public.questions q
  WHERE q.stage_id = p_stage_id AND q.is_active = true;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'question_id', s.question_id,
      'submitted_code', s.submitted_code,
      'language', s.language,
      'status', s.status,
      'updated_at', s.updated_at,
      'submitted_at', s.submitted_at
    )
  ), '[]'::jsonb) INTO v_drafts
  FROM public.submissions s
  WHERE s.participant_id = v_p.id AND s.stage_id = p_stage_id;

  RETURN jsonb_build_object(
    'ok', true,
    'stage_status', v_stage.status,
    'total_time_limit_seconds', v_stage.total_time_limit_seconds,
    'remaining_seconds', v_remaining,
    'submitted', v_submitted,
    'server_time', now(),
    'questions', v_questions,
    'drafts', v_drafts
  );
END;
$$;

-- Autosave code draft for Stage 2/3
CREATE OR REPLACE FUNCTION public.save_code_draft(
  p_stage_id smallint,
  p_question_id uuid,
  p_code text,
  p_language text,
  p_session_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_stage public.stages%ROWTYPE;
  v_remaining integer;
  v_existing_status text;
BEGIN
  IF p_stage_id NOT IN (2, 3) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_STAGE');
  END IF;

  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid() AND active_session_token = p_session_token;
  IF NOT FOUND OR v_p.is_disqualified THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SESSION');
  END IF;
  IF (p_stage_id = 2 AND NOT v_p.qualified_stage_2) OR (p_stage_id = 3 AND NOT v_p.qualified_stage_3) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_QUALIFIED');
  END IF;

  SELECT * INTO v_stage FROM public.stages WHERE id = p_stage_id;
  v_remaining := public.compute_stage_remaining_seconds(p_stage_id);
  IF v_stage.status <> 'active' OR v_remaining <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'STAGE_LOCKED', 'remaining_seconds', v_remaining);
  END IF;

  SELECT status INTO v_existing_status
  FROM public.submissions
  WHERE participant_id = v_p.id AND question_id = p_question_id;

  IF v_existing_status IN ('submitted', 'auto_submitted') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ALREADY_SUBMITTED');
  END IF;

  INSERT INTO public.submissions (
    participant_id, stage_id, question_id,
    submitted_code, language, status, updated_at
  )
  VALUES (v_p.id, p_stage_id, p_question_id, p_code, p_language, 'draft', now())
  ON CONFLICT (participant_id, question_id) DO UPDATE
  SET submitted_code = EXCLUDED.submitted_code,
      language = EXCLUDED.language,
      updated_at = now()
  WHERE public.submissions.status = 'draft';

  UPDATE public.participants
  SET current_stage_id = p_stage_id,
      current_question_id = p_question_id,
      last_seen_at = now()
  WHERE id = v_p.id;

  RETURN jsonb_build_object('ok', true, 'saved_at', now(), 'remaining_seconds', v_remaining);
END;
$$;

-- Submit a single coding question
CREATE OR REPLACE FUNCTION public.submit_coding_question(
  p_stage_id smallint,
  p_question_id uuid,
  p_code text,
  p_language text,
  p_session_token text,
  p_is_auto boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_stage public.stages%ROWTYPE;
  v_remaining integer;
  v_elapsed integer;
  v_status text;
BEGIN
  IF p_stage_id NOT IN (2, 3) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_STAGE');
  END IF;

  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid() AND active_session_token = p_session_token;
  IF NOT FOUND OR v_p.is_disqualified THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SESSION');
  END IF;
  IF (p_stage_id = 2 AND NOT v_p.qualified_stage_2) OR (p_stage_id = 3 AND NOT v_p.qualified_stage_3) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_QUALIFIED');
  END IF;

  SELECT * INTO v_stage FROM public.stages WHERE id = p_stage_id;
  v_remaining := public.compute_stage_remaining_seconds(p_stage_id);
  v_elapsed := GREATEST(0, COALESCE(v_stage.total_time_limit_seconds, 0) - v_remaining);
  v_status := CASE WHEN p_is_auto OR v_remaining <= 0 THEN 'auto_submitted' ELSE 'submitted' END;

  INSERT INTO public.submissions (
    participant_id, stage_id, question_id,
    submitted_code, language, status,
    time_taken_seconds, submitted_at, updated_at
  )
  VALUES (v_p.id, p_stage_id, p_question_id, p_code, p_language, v_status, v_elapsed, now(), now())
  ON CONFLICT (participant_id, question_id) DO UPDATE
  SET submitted_code = EXCLUDED.submitted_code,
      language = EXCLUDED.language,
      status = v_status,
      time_taken_seconds = EXCLUDED.time_taken_seconds,
      submitted_at = COALESCE(public.submissions.submitted_at, now()),
      updated_at = now()
  WHERE public.submissions.status = 'draft';

  RETURN jsonb_build_object('ok', true, 'status', v_status, 'submitted_at', now());
END;
$$;

-- Submit all questions in Stage 2 or Stage 3
CREATE OR REPLACE FUNCTION public.submit_coding_stage(
  p_stage_id smallint,
  p_session_token text,
  p_is_auto boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_stage public.stages%ROWTYPE;
  v_remaining integer;
  v_elapsed integer;
  v_status text;
  v_q record;
BEGIN
  IF p_stage_id NOT IN (2, 3) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_STAGE');
  END IF;

  SELECT * INTO v_p
  FROM public.participants
  WHERE auth_user_id = auth.uid() AND active_session_token = p_session_token;
  IF NOT FOUND OR v_p.is_disqualified THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SESSION');
  END IF;

  SELECT * INTO v_stage FROM public.stages WHERE id = p_stage_id;
  v_remaining := public.compute_stage_remaining_seconds(p_stage_id);
  v_elapsed := GREATEST(0, COALESCE(v_stage.total_time_limit_seconds, 0) - v_remaining);
  v_status := CASE WHEN p_is_auto OR v_remaining <= 0 THEN 'auto_submitted' ELSE 'submitted' END;

  -- Convert existing drafts to submitted/auto_submitted
  UPDATE public.submissions
  SET status = v_status,
      time_taken_seconds = COALESCE(time_taken_seconds, v_elapsed),
      submitted_at = COALESCE(submitted_at, now()),
      updated_at = now()
  WHERE participant_id = v_p.id AND stage_id = p_stage_id AND status = 'draft';

  -- Ensure every active question has a record (unanswered if never touched)
  FOR v_q IN
    SELECT id, language, code_snippet FROM public.questions
    WHERE stage_id = p_stage_id AND is_active = true
  LOOP
    INSERT INTO public.submissions (
      participant_id, stage_id, question_id,
      submitted_code, language, status,
      time_taken_seconds, submitted_at, updated_at
    )
    VALUES (v_p.id, p_stage_id, v_q.id, v_q.code_snippet, v_q.language, 'unanswered', v_elapsed, now(), now())
    ON CONFLICT (participant_id, question_id) DO NOTHING;
  END LOOP;

  IF p_stage_id = 2 THEN
    UPDATE public.participants SET stage2_submitted = true WHERE id = v_p.id;
  ELSE
    UPDATE public.participants SET stage3_submitted = true WHERE id = v_p.id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', v_status);
END;
$$;

-- ============================================================================
-- ADMIN RPCs
-- ============================================================================

-- Auto-claim pre-authorized admin invite when an Auth user logs in
CREATE OR REPLACE FUNCTION public.admin_claim_invite()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_admin public.admins%ROWTYPE;
  v_invite public.admin_invites%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_AUTH');
  END IF;

  SELECT * INTO v_admin FROM public.admins WHERE user_id = v_uid AND is_active = true;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'admin', to_jsonb(v_admin));
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  IF v_email IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_ADMIN');
  END IF;

  SELECT * INTO v_invite FROM public.admin_invites WHERE lower(email) = v_email;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_ADMIN');
  END IF;

  INSERT INTO public.admins (user_id, email, display_name, role, is_active, created_by)
  VALUES (v_uid, v_email, v_invite.display_name, v_invite.role, true, v_invite.invited_by)
  ON CONFLICT (user_id) DO UPDATE
  SET is_active = true, role = EXCLUDED.role, display_name = EXCLUDED.display_name
  RETURNING * INTO v_admin;

  DELETE FROM public.admin_invites WHERE lower(email) = v_email;

  RETURN jsonb_build_object('ok', true, 'admin', to_jsonb(v_admin));
END;
$$;

-- Start a stage
CREATE OR REPLACE FUNCTION public.admin_start_stage(p_stage_id smallint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  -- End any other currently active/paused stage cleanly
  UPDATE public.stages
  SET status = 'ended', ended_at = now(), paused_at = NULL, updated_by = auth.uid(), updated_at = now()
  WHERE id <> p_stage_id AND status IN ('active', 'paused');

  UPDATE public.stages
  SET status = 'active',
      started_at = now(),
      paused_at = NULL,
      paused_duration_seconds = 0,
      ended_at = NULL,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = p_stage_id;

  UPDATE public.competition_state
  SET current_stage_id = p_stage_id, updated_at = now()
  WHERE id = 1;

  PERFORM public.log_admin_action('stage_start', 'stage', p_stage_id::text, '{}'::jsonb);
END;
$$;

-- Pause a stage
CREATE OR REPLACE FUNCTION public.admin_pause_stage(p_stage_id smallint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  UPDATE public.stages
  SET status = 'paused',
      paused_at = now(),
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = p_stage_id AND status = 'active';

  PERFORM public.log_admin_action('stage_pause', 'stage', p_stage_id::text, '{}'::jsonb);
END;
$$;

-- Resume a paused stage (shifts Stage 1 question timers accurately!)
CREATE OR REPLACE FUNCTION public.admin_resume_stage(p_stage_id smallint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stage public.stages%ROWTYPE;
  v_pause_delta integer;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  SELECT * INTO v_stage FROM public.stages WHERE id = p_stage_id;
  IF NOT FOUND OR v_stage.status <> 'paused' THEN RETURN; END IF;

  v_pause_delta := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (now() - COALESCE(v_stage.paused_at, now()))))::integer);

  UPDATE public.stages
  SET status = 'active',
      paused_at = NULL,
      paused_duration_seconds = paused_duration_seconds + v_pause_delta,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = p_stage_id;

  -- Freeze-compensation for every active Stage 1 participant timer
  IF p_stage_id = 1 AND v_pause_delta > 0 THEN
    UPDATE public.participant_stage_state
    SET question_started_at = question_started_at + make_interval(secs => v_pause_delta),
        updated_at = now()
    WHERE stage_id = 1 AND NOT is_completed AND question_started_at IS NOT NULL;
  END IF;

  PERFORM public.log_admin_action('stage_resume', 'stage', p_stage_id::text, jsonb_build_object('pause_delta_seconds', v_pause_delta));
END;
$$;

-- End a stage & auto-submit open drafts
CREATE OR REPLACE FUNCTION public.admin_end_stage(p_stage_id smallint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  UPDATE public.stages
  SET status = 'ended',
      ended_at = now(),
      paused_at = NULL,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = p_stage_id;

  IF p_stage_id IN (2, 3) THEN
    UPDATE public.submissions
    SET status = 'auto_submitted',
        submitted_at = COALESCE(submitted_at, now()),
        updated_at = now()
    WHERE stage_id = p_stage_id AND status = 'draft';

    IF p_stage_id = 2 THEN
      UPDATE public.participants SET stage2_submitted = true WHERE qualified_stage_2;
    ELSE
      UPDATE public.participants SET stage3_submitted = true WHERE qualified_stage_3;
    END IF;
  END IF;

  PERFORM public.log_admin_action('stage_end', 'stage', p_stage_id::text, '{}'::jsonb);
END;
$$;

-- Return competition to lobby
CREATE OR REPLACE FUNCTION public.admin_return_to_lobby()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.competition_state SET current_stage_id = NULL, updated_at = now() WHERE id = 1;
  PERFORM public.log_admin_action('return_to_lobby', 'competition', '1', '{}'::jsonb);
END;
$$;

-- Rename stage, update tagline, description, and timer limits
CREATE OR REPLACE FUNCTION public.admin_update_stage(
  p_stage_id smallint,
  p_name text,
  p_tagline text,
  p_description text DEFAULT NULL,
  p_question_time_limit_seconds integer DEFAULT NULL,
  p_total_time_limit_seconds integer DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  UPDATE public.stages
  SET name = trim(p_name),
      tagline = trim(p_tagline),
      description = COALESCE(p_description, description),
      question_time_limit_seconds = CASE WHEN p_stage_id = 1 THEN COALESCE(p_question_time_limit_seconds, question_time_limit_seconds) ELSE question_time_limit_seconds END,
      total_time_limit_seconds = CASE WHEN p_stage_id IN (2, 3) THEN COALESCE(p_total_time_limit_seconds, total_time_limit_seconds) ELSE total_time_limit_seconds END,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = p_stage_id;

  PERFORM public.log_admin_action('stage_update', 'stage', p_stage_id::text, jsonb_build_object('name', p_name, 'tagline', p_tagline));
END;
$$;

-- List questions with secrets (Admin only)
CREATE OR REPLACE FUNCTION public.admin_list_questions_with_secrets(p_stage_id smallint DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'stage_id', q.stage_id,
        'order_index', q.order_index,
        'title', q.title,
        'prompt', q.prompt,
        'language', q.language,
        'code_snippet', q.code_snippet,
        'options', q.options,
        'bug_count', q.bug_count,
        'difficulty', q.difficulty,
        'marks', q.marks,
        'time_limit_seconds', q.time_limit_seconds,
        'is_active', q.is_active,
        'correct_option_index', qs.correct_option_index,
        'correct_solution', qs.correct_solution,
        'explanation', qs.explanation,
        'updated_at', q.updated_at
      ) ORDER BY q.stage_id, q.order_index, q.created_at
    )
    FROM public.questions q
    LEFT JOIN public.question_secrets qs ON qs.question_id = q.id
    WHERE p_stage_id IS NULL OR q.stage_id = p_stage_id
  ), '[]'::jsonb);
END;
$$;

-- Create or update a question + secret atomically
CREATE OR REPLACE FUNCTION public.admin_upsert_question(
  p_id uuid,
  p_stage_id smallint,
  p_order_index integer,
  p_title text,
  p_prompt text,
  p_language text,
  p_code_snippet text,
  p_options jsonb,
  p_bug_count integer,
  p_difficulty text,
  p_marks numeric,
  p_time_limit_seconds integer,
  p_is_active boolean,
  p_correct_option_index integer,
  p_correct_solution text,
  p_explanation text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.questions (
      stage_id, order_index, title, prompt, language, code_snippet,
      options, bug_count, difficulty, marks, time_limit_seconds, is_active, updated_at
    )
    VALUES (
      p_stage_id, p_order_index, trim(p_title), p_prompt, p_language, p_code_snippet,
      p_options, p_bug_count, p_difficulty, p_marks, p_time_limit_seconds, COALESCE(p_is_active, true), now()
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.questions
    SET stage_id = p_stage_id,
        order_index = p_order_index,
        title = trim(p_title),
        prompt = p_prompt,
        language = p_language,
        code_snippet = p_code_snippet,
        options = p_options,
        bug_count = p_bug_count,
        difficulty = p_difficulty,
        marks = p_marks,
        time_limit_seconds = p_time_limit_seconds,
        is_active = COALESCE(p_is_active, true),
        updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;
  END IF;

  INSERT INTO public.question_secrets (question_id, correct_option_index, correct_solution, explanation, updated_at)
  VALUES (v_id, p_correct_option_index, p_correct_solution, p_explanation, now())
  ON CONFLICT (question_id) DO UPDATE
  SET correct_option_index = EXCLUDED.correct_option_index,
      correct_solution = EXCLUDED.correct_solution,
      explanation = EXCLUDED.explanation,
      updated_at = now();

  PERFORM public.log_admin_action(
    CASE WHEN p_id IS NULL THEN 'question_create' ELSE 'question_update' END,
    'question', v_id::text, jsonb_build_object('stage_id', p_stage_id, 'title', p_title)
  );

  RETURN v_id;
END;
$$;

-- Delete question
CREATE OR REPLACE FUNCTION public.admin_delete_question(p_question_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  DELETE FROM public.questions WHERE id = p_question_id;
  PERFORM public.log_admin_action('question_delete', 'question', p_question_id::text, '{}'::jsonb);
END;
$$;

-- Set qualification for Stage 2 or Stage 3
CREATE OR REPLACE FUNCTION public.admin_set_qualification(
  p_participant_ids uuid[],
  p_target_stage_id smallint,
  p_qualified boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF p_target_stage_id = 2 THEN
    UPDATE public.participants SET qualified_stage_2 = p_qualified WHERE id = ANY(p_participant_ids);
  ELSIF p_target_stage_id = 3 THEN
    UPDATE public.participants SET qualified_stage_3 = p_qualified WHERE id = ANY(p_participant_ids);
  END IF;
  PERFORM public.log_admin_action('qualification_update', 'stage', p_target_stage_id::text,
    jsonb_build_object('count', array_length(p_participant_ids, 1), 'qualified', p_qualified));
END;
$$;

-- Qualify top N participants for Stage 2 or 3
CREATE OR REPLACE FUNCTION public.admin_qualify_top_n(
  p_target_stage_id smallint,
  p_top_n integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ids uuid[];
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  IF p_target_stage_id = 2 THEN
    SELECT array_agg(id) INTO v_ids FROM (
      SELECT id FROM public.participants
      WHERE NOT is_disqualified
      ORDER BY stage1_score DESC, stage1_time_taken_seconds ASC, registered_at ASC
      LIMIT p_top_n
    ) sub;
    UPDATE public.participants SET qualified_stage_2 = (id = ANY(COALESCE(v_ids, ARRAY[]::uuid[])));
  ELSIF p_target_stage_id = 3 THEN
    SELECT array_agg(id) INTO v_ids FROM (
      SELECT id FROM public.participants
      WHERE NOT is_disqualified AND qualified_stage_2
      ORDER BY (stage1_score + stage2_score) DESC, stage1_time_taken_seconds ASC, registered_at ASC
      LIMIT p_top_n
    ) sub;
    UPDATE public.participants SET qualified_stage_3 = (id = ANY(COALESCE(v_ids, ARRAY[]::uuid[])));
  END IF;

  PERFORM public.log_admin_action('qualify_top_n', 'stage', p_target_stage_id::text,
    jsonb_build_object('top_n', p_top_n, 'qualified_count', COALESCE(array_length(v_ids, 1), 0)));
  RETURN COALESCE(array_length(v_ids, 1), 0);
END;
$$;

-- Release duplicate-login lock
CREATE OR REPLACE FUNCTION public.admin_release_session(p_participant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.participants
  SET session_locked = false, active_session_token = NULL, is_online = false
  WHERE id = p_participant_id;
  PERFORM public.log_admin_action('release_session', 'participant', p_participant_id::text, '{}'::jsonb);
END;
$$;

-- Disqualify / reinstate participant
CREATE OR REPLACE FUNCTION public.admin_set_disqualified(
  p_participant_id uuid,
  p_disqualified boolean,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.participants
  SET is_disqualified = p_disqualified,
      disqualification_reason = CASE WHEN p_disqualified THEN p_reason ELSE NULL END
  WHERE id = p_participant_id;
  PERFORM public.log_admin_action(
    CASE WHEN p_disqualified THEN 'disqualify' ELSE 'reinstate' END,
    'participant', p_participant_id::text, jsonb_build_object('reason', p_reason)
  );
END;
$$;

-- Auto-recalculate all Stage 1 MCQ scores from question_secrets
CREATE OR REPLACE FUNCTION public.admin_recalculate_stage1_scores()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  UPDATE public.submissions s
  SET is_correct = (s.selected_option_index IS NOT NULL AND s.selected_option_index = qs.correct_option_index),
      marks_awarded = CASE
        WHEN s.selected_option_index IS NOT NULL AND s.selected_option_index = qs.correct_option_index THEN q.marks
        ELSE 0
      END,
      updated_at = now()
  FROM public.questions q
  JOIN public.question_secrets qs ON qs.question_id = q.id
  WHERE s.question_id = q.id AND s.stage_id = 1;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.participants p
  SET stage1_score = COALESCE((
    SELECT sum(COALESCE(s.marks_awarded, 0))
    FROM public.submissions s
    WHERE s.participant_id = p.id AND s.stage_id = 1
  ), 0);

  PERFORM public.log_admin_action('recalculate_stage1', 'stage', '1', jsonb_build_object('rows_updated', v_count));
  RETURN v_count;
END;
$$;

-- Review queue for Stage 2 & 3 (shows which admin claimed each submission!)
CREATE OR REPLACE FUNCTION public.admin_get_review_queue(p_stage_id smallint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'stage_id', s.stage_id,
        'participant_id', s.participant_id,
        'participant_name', p.name,
        'roll_number', p.roll_number,
        'team_name', p.team_name,
        'question_id', s.question_id,
        'question_title', q.title,
        'question_order', q.order_index,
        'max_marks', q.marks,
        'language', COALESCE(s.language, q.language),
        'status', s.status,
        'marks_awarded', s.marks_awarded,
        'reviewer_comment', s.reviewer_comment,
        'reviewed_by', s.reviewed_by,
        'reviewed_by_name', ra.display_name,
        'reviewed_at', s.reviewed_at,
        'review_claimed_by', s.review_claimed_by,
        'review_claimed_by_name', ca.display_name,
        'review_claimed_at', s.review_claimed_at,
        'lock_expired', (s.review_claimed_at IS NOT NULL AND s.review_claimed_at < now() - interval '15 minutes'),
        'submitted_at', s.submitted_at,
        'updated_at', s.updated_at
      ) ORDER BY q.order_index, p.roll_number
    )
    FROM public.submissions s
    JOIN public.participants p ON p.id = s.participant_id
    JOIN public.questions q ON q.id = s.question_id
    LEFT JOIN public.admins ca ON ca.user_id = s.review_claimed_by
    LEFT JOIN public.admins ra ON ra.user_id = s.reviewed_by
    WHERE s.stage_id = p_stage_id
  ), '[]'::jsonb);
END;
$$;

-- Atomic claim lock so two admins never check the same submission simultaneously
CREATE OR REPLACE FUNCTION public.admin_claim_submission(
  p_submission_id uuid,
  p_force boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub public.submissions%ROWTYPE;
  v_holder_name text;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  SELECT * INTO v_sub FROM public.submissions WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  END IF;

  IF v_sub.review_claimed_by IS NOT NULL
     AND v_sub.review_claimed_by <> auth.uid()
     AND v_sub.review_claimed_at > now() - interval '15 minutes'
     AND NOT (p_force AND public.is_super_admin()) THEN
    SELECT display_name INTO v_holder_name FROM public.admins WHERE user_id = v_sub.review_claimed_by;
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'LOCKED_BY_OTHER',
      'claimed_by_name', COALESCE(v_holder_name, 'Another admin'),
      'claimed_at', v_sub.review_claimed_at
    );
  END IF;

  UPDATE public.submissions
  SET review_claimed_by = auth.uid(),
      review_claimed_at = now()
  WHERE id = p_submission_id;

  RETURN jsonb_build_object('ok', true, 'claimed_by', auth.uid(), 'claimed_at', now());
END;
$$;

-- Release review lock
CREATE OR REPLACE FUNCTION public.admin_release_submission(p_submission_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.submissions
  SET review_claimed_by = NULL, review_claimed_at = NULL
  WHERE id = p_submission_id
    AND (review_claimed_by = auth.uid() OR public.is_super_admin());
END;
$$;

-- Get submission detail with side-by-side correct solution (Admin only!)
CREATE OR REPLACE FUNCTION public.admin_get_submission_detail(p_submission_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  RETURN (
    SELECT jsonb_build_object(
      'id', s.id,
      'stage_id', s.stage_id,
      'status', s.status,
      'submitted_code', s.submitted_code,
      'language', COALESCE(s.language, q.language),
      'marks_awarded', s.marks_awarded,
      'reviewer_comment', s.reviewer_comment,
      'review_claimed_by', s.review_claimed_by,
      'review_claimed_by_name', ca.display_name,
      'reviewed_by_name', ra.display_name,
      'reviewed_at', s.reviewed_at,
      'submitted_at', s.submitted_at,
      'participant', jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'roll_number', p.roll_number,
        'team_name', p.team_name,
        'tab_switches', p.tab_switches
      ),
      'question', jsonb_build_object(
        'id', q.id,
        'title', q.title,
        'prompt', q.prompt,
        'language', q.language,
        'code_snippet', q.code_snippet,
        'marks', q.marks,
        'bug_count', q.bug_count,
        'difficulty', q.difficulty,
        'correct_solution', qs.correct_solution,
        'explanation', qs.explanation
      )
    )
    FROM public.submissions s
    JOIN public.participants p ON p.id = s.participant_id
    JOIN public.questions q ON q.id = s.question_id
    LEFT JOIN public.question_secrets qs ON qs.question_id = q.id
    LEFT JOIN public.admins ca ON ca.user_id = s.review_claimed_by
    LEFT JOIN public.admins ra ON ra.user_id = s.reviewed_by
    WHERE s.id = p_submission_id
  );
END;
$$;

-- Grade a Stage 2/3 submission & recompute participant's stage score
CREATE OR REPLACE FUNCTION public.admin_grade_submission(
  p_submission_id uuid,
  p_marks numeric,
  p_comment text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub public.submissions%ROWTYPE;
  v_max numeric(10, 2);
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  SELECT * INTO v_sub FROM public.submissions WHERE id = p_submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found'; END IF;

  IF v_sub.review_claimed_by IS NOT NULL
     AND v_sub.review_claimed_by <> auth.uid()
     AND v_sub.review_claimed_at > now() - interval '15 minutes'
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Submission is currently locked by another admin';
  END IF;

  SELECT marks INTO v_max FROM public.questions WHERE id = v_sub.question_id;
  IF p_marks < 0 OR p_marks > v_max THEN
    RAISE EXCEPTION 'Marks must be between 0 and %', v_max;
  END IF;

  UPDATE public.submissions
  SET marks_awarded = p_marks,
      reviewer_comment = p_comment,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_claimed_by = NULL,
      review_claimed_at = NULL,
      updated_at = now()
  WHERE id = p_submission_id;

  IF v_sub.stage_id = 2 THEN
    UPDATE public.participants
    SET stage2_score = COALESCE((
      SELECT sum(COALESCE(marks_awarded, 0)) FROM public.submissions
      WHERE participant_id = v_sub.participant_id AND stage_id = 2
    ), 0)
    WHERE id = v_sub.participant_id;
  ELSIF v_sub.stage_id = 3 THEN
    UPDATE public.participants
    SET stage3_score = COALESCE((
      SELECT sum(COALESCE(marks_awarded, 0)) FROM public.submissions
      WHERE participant_id = v_sub.participant_id AND stage_id = 3
    ), 0)
    WHERE id = v_sub.participant_id;
  END IF;

  PERFORM public.log_admin_action('grade_submission', 'submission', p_submission_id::text,
    jsonb_build_object('marks', p_marks, 'stage_id', v_sub.stage_id));
END;
$$;

-- Super-admin: Invite or promote an admin by email
CREATE OR REPLACE FUNCTION public.admin_invite_admin(
  p_email text,
  p_display_name text,
  p_role text DEFAULT 'admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := lower(trim(p_email));
  v_existing_uid uuid;
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Super admin access required'; END IF;
  IF p_role NOT IN ('admin', 'super_admin') THEN RAISE EXCEPTION 'Invalid role'; END IF;

  SELECT id INTO v_existing_uid FROM auth.users WHERE lower(email) = v_email;

  IF v_existing_uid IS NOT NULL THEN
    INSERT INTO public.admins (user_id, email, display_name, role, is_active, created_by)
    VALUES (v_existing_uid, v_email, trim(p_display_name), p_role, true, auth.uid())
    ON CONFLICT (user_id) DO UPDATE
    SET is_active = true, role = EXCLUDED.role, display_name = EXCLUDED.display_name;

    DELETE FROM public.admin_invites WHERE lower(email) = v_email;
    PERFORM public.log_admin_action('admin_add_direct', 'admin', v_existing_uid::text, jsonb_build_object('email', v_email, 'role', p_role));
    RETURN jsonb_build_object('ok', true, 'mode', 'promoted_existing_user');
  END IF;

  INSERT INTO public.admin_invites (email, display_name, role, invited_by)
  VALUES (v_email, trim(p_display_name), p_role, auth.uid())
  ON CONFLICT (email) DO UPDATE
  SET display_name = EXCLUDED.display_name, role = EXCLUDED.role, invited_by = auth.uid();

  PERFORM public.log_admin_action('admin_invite', 'admin_invite', v_email, jsonb_build_object('role', p_role));
  RETURN jsonb_build_object('ok', true, 'mode', 'invited');
END;
$$;

-- Super-admin: Remove an admin
CREATE OR REPLACE FUNCTION public.admin_remove_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_super_count integer;
  v_target_role text;
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Super admin access required'; END IF;
  IF p_user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot remove your own super admin account'; END IF;

  SELECT role INTO v_target_role FROM public.admins WHERE user_id = p_user_id;
  IF v_target_role = 'super_admin' THEN
    SELECT count(*) INTO v_super_count FROM public.admins WHERE role = 'super_admin' AND is_active = true;
    IF v_super_count <= 1 THEN
      RAISE EXCEPTION 'Cannot remove the last active super admin';
    END IF;
  END IF;

  DELETE FROM public.admins WHERE user_id = p_user_id;
  PERFORM public.log_admin_action('admin_remove', 'admin', p_user_id::text, '{}'::jsonb);
END;
$$;

-- Super-admin: Remove pending invite
CREATE OR REPLACE FUNCTION public.admin_remove_invite(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Super admin access required'; END IF;
  DELETE FROM public.admin_invites WHERE lower(email) = lower(trim(p_email));
  PERFORM public.log_admin_action('admin_invite_remove', 'admin_invite', p_email, '{}'::jsonb);
END;
$$;

-- Toggle registration open/closed
CREATE OR REPLACE FUNCTION public.admin_set_registration_open(p_open boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.competition_state SET registration_open = p_open, updated_at = now() WHERE id = 1;
  PERFORM public.log_admin_action('registration_toggle', 'competition', '1', jsonb_build_object('open', p_open));
END;
$$;

-- Grant execute permissions cleanly
REVOKE EXECUTE ON FUNCTION public.log_admin_action(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_stage_remaining_seconds(smallint) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_participant(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resume_participant(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.heartbeat_participant(text, smallint, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_participant_offline(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_tab_switch(text, smallint, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_stage1_state(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_stage1_answer(text, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_coding_stage_state(smallint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_code_draft(smallint, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_coding_question(smallint, uuid, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_coding_stage(smallint, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_claim_invite() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_start_stage(smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_pause_stage(smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resume_stage(smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_end_stage(smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_return_to_lobby() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_stage(smallint, text, text, text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_questions_with_secrets(smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_question(uuid, smallint, integer, text, text, text, text, jsonb, integer, text, numeric, integer, boolean, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_question(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_qualification(uuid[], smallint, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_qualify_top_n(smallint, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_release_session(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_disqualified(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_recalculate_stage1_scores() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_review_queue(smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_claim_submission(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_release_submission(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_submission_detail(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grade_submission(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_invite_admin(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_remove_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_remove_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_registration_open(boolean) TO authenticated;
