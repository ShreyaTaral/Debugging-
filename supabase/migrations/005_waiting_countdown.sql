-- ============================================================================
-- THE UPSIDE DOWN DEBUG — 005: Inter-Stage Waiting Countdown Timer
-- Run this in Supabase SQL Editor (New snippet -> Paste -> Run).
-- Safe & idempotent on existing databases.
-- ============================================================================

ALTER TABLE public.competition_state
  ADD COLUMN IF NOT EXISTS waiting_stage_id smallint REFERENCES public.stages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS waiting_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS waiting_message text;

-- Set / start a live "Starting Soon" waiting countdown for all participants
CREATE OR REPLACE FUNCTION public.admin_set_waiting_timer(
  p_stage_id smallint,
  p_duration_seconds integer,
  p_message text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF p_stage_id NOT IN (1, 2, 3) THEN RAISE EXCEPTION 'Stage ID must be 1, 2, or 3'; END IF;
  IF p_duration_seconds < 5 OR p_duration_seconds > 7200 THEN
    RAISE EXCEPTION 'Waiting duration must be between 5 and 7200 seconds';
  END IF;

  UPDATE public.competition_state
  SET waiting_stage_id = p_stage_id,
      waiting_ends_at = now() + make_interval(secs => p_duration_seconds),
      waiting_message = NULLIF(trim(COALESCE(p_message, '')), ''),
      updated_at = now()
  WHERE id = 1;

  PERFORM public.log_admin_action(
    'waiting_timer_set',
    'stage',
    p_stage_id::text,
    jsonb_build_object('duration_seconds', p_duration_seconds, 'message', p_message)
  );
END;
$$;

-- Increase or decrease the active waiting countdown on the spot (+30s, +60s, -30s, etc.)
CREATE OR REPLACE FUNCTION public.admin_adjust_waiting_timer(
  p_delta_seconds integer
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_curr timestamptz;
  v_next timestamptz;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  SELECT waiting_ends_at INTO v_curr FROM public.competition_state WHERE id = 1;
  IF v_curr IS NULL THEN
    RAISE EXCEPTION 'No active waiting countdown to adjust';
  END IF;

  -- Keep end time at least 5 seconds ahead of now() so subtracting never breaks into negative
  v_next := GREATEST(now() + interval '5 seconds', GREATEST(v_curr, now()) + make_interval(secs => p_delta_seconds));

  UPDATE public.competition_state
  SET waiting_ends_at = v_next,
      updated_at = now()
  WHERE id = 1;

  PERFORM public.log_admin_action(
    'waiting_timer_adjust',
    'competition',
    '1',
    jsonb_build_object('delta_seconds', p_delta_seconds, 'new_ends_at', v_next)
  );

  RETURN v_next;
END;
$$;

-- Cancel waiting countdown and return to standard lobby
CREATE OR REPLACE FUNCTION public.admin_clear_waiting_timer()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

  UPDATE public.competition_state
  SET waiting_stage_id = NULL,
      waiting_ends_at = NULL,
      waiting_message = NULL,
      updated_at = now()
  WHERE id = 1;

  PERFORM public.log_admin_action('waiting_timer_clear', 'competition', '1', '{}'::jsonb);
END;
$$;

-- Automatically clear waiting timer when admin clicks Start Stage
CREATE OR REPLACE FUNCTION public.admin_start_stage(p_stage_id smallint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admin access required'; END IF;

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
  SET current_stage_id = p_stage_id,
      waiting_stage_id = NULL,
      waiting_ends_at = NULL,
      waiting_message = NULL,
      updated_at = now()
  WHERE id = 1;

  PERFORM public.log_admin_action('stage_start', 'stage', p_stage_id::text, '{}'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_waiting_timer(smallint, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_waiting_timer(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_waiting_timer() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_start_stage(smallint) TO authenticated;
