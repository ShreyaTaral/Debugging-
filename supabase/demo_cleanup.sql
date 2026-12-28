-- ============================================================================
-- THE UPSIDE DOWN DEBUG — Demo Data Cleanup
-- Deletes ONLY the demo participants (DEMO-*) and cascades their submissions
-- and tab-switch logs. Real participants, stages, questions, and admins stay safe.
-- ============================================================================

DELETE FROM public.participants
WHERE roll_number LIKE 'DEMO-%';
