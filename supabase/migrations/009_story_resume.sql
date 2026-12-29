ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS story_phase text;

UPDATE public.participants
SET story_phase = CASE
  WHEN screen = 'ready' AND level = 2 THEN 'l1Outro'
  WHEN screen = 'ready' AND level = 3 THEN 'l2Outro'
  ELSE 'field'
END
WHERE story_phase IS NULL;

ALTER TABLE public.participants
  ALTER COLUMN story_phase SET DEFAULT 'field',
  ALTER COLUMN story_phase SET NOT NULL;
