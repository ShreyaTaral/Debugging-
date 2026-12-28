-- ============================================================================
-- THE UPSIDE DOWN DEBUG — 004: Emergency Access & Waiting-Time Re-Login
-- Run this in Supabase SQL Editor on an existing database (safe & idempotent).
--
-- What this adds:
--   1. Waiting-time re-login: if a participant disconnected (offline > 45s)
--      during waiting time (lobby / between stages / stage paused / stage done),
--      they can log straight back in with their Roll Number without waiting for
--      an admin unlock. Mid-round duplicate logins stay strictly blocked.
--   2. Preserves ALL attempted & saved questions — nothing is overwritten.
--   3. Admin RPC `admin_emergency_unlock(participant_id, clear_pin, lock_attempted)`
--      so an admin can unlock a stuck mid-round student, optionally clear a
--      forgotten Recovery PIN, and optionally finalize only the questions they
--      actually attempted/saved if they have to leave the round early.
-- ============================================================================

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
  v_in_waiting_time boolean := false;
  v_is_recently_active boolean := false;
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
    v_is_recently_active := (
      v_existing.is_online
      AND v_existing.last_seen_at > now() - interval '45 seconds'
    );

    -- Check whether this participant is currently in waiting time (not actively mid-round)
    v_in_waiting_time := (
      v_comp.current_stage_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM public.stages s
        WHERE s.id = v_comp.current_stage_id AND s.status = 'active'
      )
      OR (v_comp.current_stage_id = 1 AND v_existing.stage1_completed)
      OR (v_comp.current_stage_id = 2 AND (NOT v_existing.qualified_stage_2 OR v_existing.stage2_submitted))
      OR (v_comp.current_stage_id = 3 AND (NOT v_existing.qualified_stage_3 OR v_existing.stage3_submitted))
    );

    -- Allow direct re-login if:
    --   (a) same device session token (page refresh), OR
    --   (b) admin released the lock (session_locked = false), OR
    --   (c) participant is offline (>45s) AND currently in waiting time!
    IF v_existing.session_locked
       AND v_existing.active_session_token IS NOT NULL
       AND v_existing.active_session_token <> p_session_token
       AND NOT (v_in_waiting_time AND NOT v_is_recently_active) THEN
      INSERT INTO public.tab_switch_logs (participant_id, stage_id, event_type, details)
      VALUES (
        v_existing.id,
        v_existing.current_stage_id,
        'duplicate_login_blocked',
        CASE
          WHEN v_in_waiting_time THEN 'Blocked duplicate login while participant is still online in lobby for ' || v_roll
          ELSE 'Blocked mid-round duplicate login attempt for roll number ' || v_roll
        END
      );
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'DUPLICATE_LOGIN',
        'message', CASE
          WHEN v_in_waiting_time THEN 'This roll number is currently open in another active window. Close it or wait 45 seconds, or ask an admin for Emergency Unlock.'
          ELSE 'Mid-round duplicate login blocked to protect your saved answers. Ask an admin to use Emergency Unlock if your PC crashed.'
        END
      );
    END IF;

    -- Verify Recovery PIN if one was set and this is a different device/session
    IF v_existing.active_session_token IS DISTINCT FROM p_session_token
       AND v_existing.recovery_pin_hash IS NOT NULL THEN
      IF p_pin IS NULL OR trim(p_pin) = '' OR v_existing.recovery_pin_hash <> crypt(trim(p_pin), v_existing.recovery_pin_hash) THEN
        RETURN jsonb_build_object(
          'ok', false,
          'error', 'INVALID_PIN',
          'message', 'Incorrect or missing Recovery PIN for this roll number. Ask an admin for Emergency Unlock if you forgot it.'
        );
      END IF;
    END IF;

    -- Log clean waiting-time self-recovery
    IF v_existing.active_session_token IS DISTINCT FROM p_session_token
       AND v_existing.session_locked
       AND v_in_waiting_time THEN
      INSERT INTO public.tab_switch_logs (participant_id, stage_id, event_type, details)
      VALUES (v_existing.id, v_existing.current_stage_id, 'window_blur', 'Waiting-time automatic re-login allowed for ' || v_roll);
    END IF;

    -- Re-bind auth user cleanly without losing ANY saved answers or scores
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

  -- Brand new participant registration
  IF NOT COALESCE(v_comp.registration_open, true) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'REGISTRATION_CLOSED',
      'message', 'Registration is currently closed by the admins.'
    );
  END IF;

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

-- Admin Emergency Access RPC
-- - Releases device session lock so participant can log back in on a new PC
-- - Optionally clears a forgotten Recovery PIN
-- - Optionally locks & saves ONLY the questions the participant actually attempted/saved
--   (never overwrites untouched questions or deletes saved work)
CREATE OR REPLACE FUNCTION public.admin_emergency_unlock(
  p_participant_id uuid,
  p_clear_pin boolean DEFAULT false,
  p_lock_attempted_only boolean DEFAULT false,
  p_reason text DEFAULT 'Emergency access granted by admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p public.participants%ROWTYPE;
  v_comp public.competition_state%ROWTYPE;
  v_locked_count integer := 0;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  SELECT * INTO v_p FROM public.participants WHERE id = p_participant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participant not found';
  END IF;

  SELECT * INTO v_comp FROM public.competition_state WHERE id = 1;

  -- Optionally lock ONLY the drafts/attempts already saved in the active stage
  IF p_lock_attempted_only AND v_comp.current_stage_id IN (2, 3) THEN
    UPDATE public.submissions
    SET status = 'auto_submitted',
        submitted_at = COALESCE(submitted_at, now()),
        updated_at = now()
    WHERE participant_id = p_participant_id
      AND stage_id = v_comp.current_stage_id
      AND status = 'draft';
    GET DIAGNOSTICS v_locked_count = ROW_COUNT;

    IF v_comp.current_stage_id = 2 THEN
      UPDATE public.participants SET stage2_submitted = true WHERE id = p_participant_id;
    ELSE
      UPDATE public.participants SET stage3_submitted = true WHERE id = p_participant_id;
    END IF;
  ELSIF p_lock_attempted_only AND v_comp.current_stage_id = 1 THEN
    UPDATE public.participant_stage_state
    SET is_completed = true, completed_at = COALESCE(completed_at, now()), updated_at = now()
    WHERE participant_id = p_participant_id AND stage_id = 1;

    UPDATE public.participants
    SET stage1_completed = true, current_question_id = NULL
    WHERE id = p_participant_id;
  END IF;

  UPDATE public.participants
  SET session_locked = false,
      active_session_token = NULL,
      is_online = false,
      recovery_pin_hash = CASE WHEN p_clear_pin THEN NULL ELSE recovery_pin_hash END
  WHERE id = p_participant_id;

  PERFORM public.log_admin_action(
    'emergency_unlock',
    'participant',
    p_participant_id::text,
    jsonb_build_object(
      'roll_number', v_p.roll_number,
      'clear_pin', p_clear_pin,
      'lock_attempted_only', p_lock_attempted_only,
      'locked_draft_count', v_locked_count,
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'roll_number', v_p.roll_number,
    'cleared_pin', p_clear_pin,
    'locked_attempted_only', p_lock_attempted_only,
    'locked_draft_count', v_locked_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_participant(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_emergency_unlock(uuid, boolean, boolean, text) TO authenticated;
