-- ============================================================================
-- THE UPSIDE DOWN DEBUG — Demo Data Seed (Safe to Remove Later)
-- Paste & Run in Supabase SQL Editor to populate realistic test data:
--   - 8 demo participants (DEMO-01 through DEMO-08)
--   - Stage 1 auto-scored MCQ submissions
--   - Stage 2 coding submissions (partial, buggy, and fixed C/Python) so you
--     can immediately test the side-by-side Monaco Review Screen & locks!
--   - Sample tab-switch & duplicate-login security logs
--
-- To remove ALL demo data before your real event, run supabase/demo_cleanup.sql
-- ============================================================================

DO $$
DECLARE
  v_p1 uuid; v_p2 uuid; v_p3 uuid; v_p4 uuid;
  v_p5 uuid; v_p6 uuid; v_p7 uuid; v_p8 uuid;
  v_s1q record;
  v_s2_q1 uuid; v_s2_q2 uuid; v_s2_q3 uuid; v_s2_q4 uuid;
  v_idx integer := 0;
BEGIN
  -- Clear any previous demo rows first so re-running is completely safe
  DELETE FROM public.participants WHERE roll_number LIKE 'DEMO-%';

  -- Insert 8 demo participants (auth_user_id is NULL so real Auth users are untouched)
  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds)
  VALUES ('Ananya Sharma',   'DEMO-01', 'Mind Flayers',     true,  now(),                        true, 2, 1, true,  true,  0, true, true,  142) RETURNING id INTO v_p1;

  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds)
  VALUES ('Rohan Verma',     'DEMO-02', 'Hawkins Lab',      true,  now(),                        true, 2, 2, true,  true,  1, true, true,  168) RETURNING id INTO v_p2;

  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds)
  VALUES ('Priya Nair',      'DEMO-03', 'Signal Breakers',  true,  now(),                        true, 2, 1, true,  false, 0, true, true,  185) RETURNING id INTO v_p3;

  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds)
  VALUES ('Karthik Rao',     'DEMO-04', 'Null Pointers',    true,  now(),                        true, 2, 3, true,  false, 3, true, true,  204) RETURNING id INTO v_p4;

  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds)
  VALUES ('Meera Iyer',      'DEMO-05', 'Syntax Ghosts',    false, now() - interval '5 minutes', true, 1, 10, false, false, 0, true, false, 219) RETURNING id INTO v_p5;

  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds)
  VALUES ('Arjun Menon',     'DEMO-06', 'Stack Rift',       true,  now(),                        true, 1, 10, false, false, 2, true, false, 240) RETURNING id INTO v_p6;

  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds)
  VALUES ('Sneha Kulkarni',  'DEMO-07', 'Red Frequency',    true,  now(),                        true, 1, 8,  false, false, 0, true, false, 255) RETURNING id INTO v_p7;

  INSERT INTO public.participants (name, roll_number, team_name, is_online, last_seen_at, session_locked, current_stage_id, current_question_order, qualified_stage_2, qualified_stage_3, tab_switches, stage1_completed, stage2_submitted, stage1_time_taken_seconds, is_disqualified, disqualification_reason)
  VALUES ('Vikram Joshi',    'DEMO-08', 'Static Shadows',   false, now() - interval '12 minutes', false, 1, 4, false, false, 6, false, false, 95, true, 'Demo: repeated tab switching during Stage 1') RETURNING id INTO v_p8;

  -- Seed Stage 1 MCQ submissions using real question_secrets so auto-scoring matches!
  FOR v_s1q IN
    SELECT q.id, q.order_index, q.marks, qs.correct_option_index
    FROM public.questions q
    JOIN public.question_secrets qs ON qs.question_id = q.id
    WHERE q.stage_id = 1 AND q.is_active = true
    ORDER BY q.order_index
  LOOP
    v_idx := v_idx + 1;

    -- Ananya: 9/10
    INSERT INTO public.submissions (participant_id, stage_id, question_id, selected_option_index, status, is_correct, marks_awarded, time_taken_seconds, submitted_at)
    VALUES (v_p1, 1, v_s1q.id,
      CASE WHEN v_idx <= 9 THEN v_s1q.correct_option_index ELSE (v_s1q.correct_option_index + 1) % 4 END,
      'submitted', v_idx <= 9, CASE WHEN v_idx <= 9 THEN v_s1q.marks ELSE 0 END, 14, now());

    -- Rohan: 8/10
    INSERT INTO public.submissions (participant_id, stage_id, question_id, selected_option_index, status, is_correct, marks_awarded, time_taken_seconds, submitted_at)
    VALUES (v_p2, 1, v_s1q.id,
      CASE WHEN v_idx <= 8 THEN v_s1q.correct_option_index ELSE (v_s1q.correct_option_index + 1) % 4 END,
      'submitted', v_idx <= 8, CASE WHEN v_idx <= 8 THEN v_s1q.marks ELSE 0 END, 17, now());

    -- Priya: 7/10
    INSERT INTO public.submissions (participant_id, stage_id, question_id, selected_option_index, status, is_correct, marks_awarded, time_taken_seconds, submitted_at)
    VALUES (v_p3, 1, v_s1q.id,
      CASE WHEN v_idx <= 7 THEN v_s1q.correct_option_index ELSE (v_s1q.correct_option_index + 2) % 4 END,
      'submitted', v_idx <= 7, CASE WHEN v_idx <= 7 THEN v_s1q.marks ELSE 0 END, 18, now());

    -- Karthik: 7/10 (1 unanswered)
    INSERT INTO public.submissions (participant_id, stage_id, question_id, selected_option_index, status, is_correct, marks_awarded, time_taken_seconds, submitted_at)
    VALUES (v_p4, 1, v_s1q.id,
      CASE WHEN v_idx <= 7 THEN v_s1q.correct_option_index WHEN v_idx = 10 THEN NULL ELSE (v_s1q.correct_option_index + 1) % 4 END,
      CASE WHEN v_idx = 10 THEN 'unanswered' ELSE 'submitted' END,
      v_idx <= 7, CASE WHEN v_idx <= 7 THEN v_s1q.marks ELSE 0 END, 20, now());

    -- Meera: 6/10
    INSERT INTO public.submissions (participant_id, stage_id, question_id, selected_option_index, status, is_correct, marks_awarded, time_taken_seconds, submitted_at)
    VALUES (v_p5, 1, v_s1q.id,
      CASE WHEN v_idx <= 6 THEN v_s1q.correct_option_index ELSE (v_s1q.correct_option_index + 1) % 4 END,
      'submitted', v_idx <= 6, CASE WHEN v_idx <= 6 THEN v_s1q.marks ELSE 0 END, 22, now());

    -- Arjun: 5/10
    INSERT INTO public.submissions (participant_id, stage_id, question_id, selected_option_index, status, is_correct, marks_awarded, time_taken_seconds, submitted_at)
    VALUES (v_p6, 1, v_s1q.id,
      CASE WHEN v_idx <= 5 THEN v_s1q.correct_option_index ELSE (v_s1q.correct_option_index + 1) % 4 END,
      'submitted', v_idx <= 5, CASE WHEN v_idx <= 5 THEN v_s1q.marks ELSE 0 END, 24, now());

    -- Sneha: 4/10
    INSERT INTO public.submissions (participant_id, stage_id, question_id, selected_option_index, status, is_correct, marks_awarded, time_taken_seconds, submitted_at)
    VALUES (v_p7, 1, v_s1q.id,
      CASE WHEN v_idx <= 4 THEN v_s1q.correct_option_index ELSE (v_s1q.correct_option_index + 1) % 4 END,
      'submitted', v_idx <= 4, CASE WHEN v_idx <= 4 THEN v_s1q.marks ELSE 0 END, 25, now());
  END LOOP;

  -- Update cached Stage 1 scores on participants
  UPDATE public.participants p
  SET stage1_score = COALESCE((
    SELECT sum(COALESCE(s.marks_awarded, 0)) FROM public.submissions s
    WHERE s.participant_id = p.id AND s.stage_id = 1
  ), 0)
  WHERE p.roll_number LIKE 'DEMO-%';

  -- Grab Stage 2 question IDs (if seeded)
  SELECT id INTO v_s2_q1 FROM public.questions WHERE stage_id = 2 AND order_index = 1 LIMIT 1;
  SELECT id INTO v_s2_q2 FROM public.questions WHERE stage_id = 2 AND order_index = 2 LIMIT 1;
  SELECT id INTO v_s2_q3 FROM public.questions WHERE stage_id = 2 AND order_index = 3 LIMIT 1;
  SELECT id INTO v_s2_q4 FROM public.questions WHERE stage_id = 2 AND order_index = 4 LIMIT 1;

  -- Stage 2 Q1 (Python Palindrome) — Ananya (perfect, ungraded), Rohan (1 bug fixed, ungraded)
  IF v_s2_q1 IS NOT NULL THEN
    INSERT INTO public.submissions (participant_id, stage_id, question_id, language, status, submitted_code, time_taken_seconds, submitted_at)
    VALUES (
      v_p1, 2, v_s2_q1, 'python', 'submitted',
      E'def is_palindrome(text):\n    cleaned = text.replace(" ", "").lower()\n    left = 0\n    right = len(cleaned) - 1\n    while left < right:\n        if cleaned[left] != cleaned[right]:\n            return False\n        left += 1\n        right -= 1\n    return True\n\nprint(is_palindrome("Never Odd Or Even"))\nprint(is_palindrome("Hawkins Lab"))',
      420, now()
    );

    INSERT INTO public.submissions (participant_id, stage_id, question_id, language, status, submitted_code, time_taken_seconds, submitted_at)
    VALUES (
      v_p2, 2, v_s2_q1, 'python', 'auto_submitted',
      E'def is_palindrome(text):\n    cleaned = text.replace(" ", "").lower()\n    left = 0\n    right = len(cleaned)  # forgot - 1\n    while left < right:\n        if cleaned[left] != cleaned[right]:\n            return False\n        left += 1\n        right -= 1\n    return True\n\nprint(is_palindrome("Never Odd Or Even"))',
      1200, now()
    );
  END IF;

  -- Stage 2 Q2 (C Average Voltage) — Priya (perfect, ungraded)
  IF v_s2_q2 IS NOT NULL THEN
    INSERT INTO public.submissions (participant_id, stage_id, question_id, language, status, submitted_code, time_taken_seconds, submitted_at)
    VALUES (
      v_p3, 2, v_s2_q2, 'c', 'submitted',
      E'#include <stdio.h>\n\nint main() {\n    float readings[5] = {2, 3, 4, 4, 4.5f};\n    float sum = 0.0f;\n    int n = 5;\n\n    for (int i = 0; i < n; i++) {\n        sum += readings[i];\n    }\n\n    float avg = sum / n;\n    printf("Average: %.2f\\n", avg);\n    return 0;\n}',
      540, now()
    );
  END IF;

  -- Stage 2 Q4 (C Swap Relay) — Karthik (fixed pointers, forgot & in main)
  IF v_s2_q4 IS NOT NULL THEN
    INSERT INTO public.submissions (participant_id, stage_id, question_id, language, status, submitted_code, time_taken_seconds, submitted_at)
    VALUES (
      v_p4, 2, v_s2_q4, 'c', 'auto_submitted',
      E'#include <stdio.h>\n\nvoid swap(int *x, int *y) {\n    int temp = *x;\n    *x = *y;\n    *y = temp;\n}\n\nint main() {\n    int a = 3, b = 9;\n    swap(a, b);  // still missing &\n    printf("a=%d, b=%d\\n", a, b);\n    return 0;\n}',
      1200, now()
    );
  END IF;

  -- Sample security / tab-switch events
  INSERT INTO public.tab_switch_logs (participant_id, stage_id, event_type, details, created_at)
  VALUES
    (v_p2, 2, 'visibility_hidden', 'Demo: switched browser tab briefly.', now() - interval '6 minutes'),
    (v_p4, 2, 'window_blur', 'Demo: browser window lost focus.', now() - interval '4 minutes'),
    (v_p4, 2, 'visibility_hidden', 'Demo: switched away from competition window.', now() - interval '3 minutes'),
    (v_p4, 2, 'duplicate_login_blocked', 'Demo: blocked second login attempt for DEMO-04.', now() - interval '2 minutes'),
    (v_p6, 1, 'visibility_hidden', 'Demo: switched tab during Stage 1.', now() - interval '9 minutes'),
    (v_p8, 1, 'fullscreen_exit', 'Demo: exited fullscreen repeatedly.', now() - interval '12 minutes');

  RAISE NOTICE 'Seeded 8 demo participants (DEMO-01 to DEMO-08), Stage 1 scores, Stage 2 code submissions, and sample security logs.';
END $$;
