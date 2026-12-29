import { Router } from 'express';
import {
  join,
  rejoin,
  getStateByToken,
  beginByToken,
  submitByToken,
} from '../stateMachine.js';
import { getParticipantByToken, setParticipantStoryPhase } from '../store.js';
import { db } from '../db.js';

const router = Router();

function getBearerToken(req) {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** Wrap async handlers — Express 4 does not catch rejections automatically. */
function ah(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// POST /api/join
router.post('/join', ah(async (req, res) => {
  const { username, collegeCode, pin } = req.body || {};
  const result = await join({ username, collegeCode, pin });

  if (
    result.error === 'invalid_username' ||
    result.error === 'invalid_college_code' ||
    result.error === 'reserved_username' ||
    result.error === 'invalid_pin_format'
  ) {
    return res.status(400).json({ error: result.error });
  }
  if (result.error === 'duplicate_username') {
    return res.status(409).json({ error: result.error });
  }
  res.json({ token: result.token, state: result.state });
}));

// POST /api/rejoin — crash / waiting-time recovery by identity.
// Body: { username, collegeCode, pin?, previousToken? } -> { token, state }
router.post('/rejoin', ah(async (req, res) => {
  const { username, collegeCode, pin, previousToken } = req.body || {};
  const result = await rejoin({ username, collegeCode, pin, previousToken });

  const statusByError = {
    invalid_username: 400,
    invalid_college_code: 400,
    unknown_participant: 404,
    identity_mismatch: 401,
    duplicate_login: 409,
    invalid_pin: 401,
  };
  if (result.error) {
    return res.status(statusByError[result.error] || 400).json({ error: result.error });
  }
  res.json({ token: result.token, state: result.state });
}));

// POST /api/demo/join — FREE DEMO entry point (is_demo=true, DEMO- roll).
// Demo sessions are fully separate from the real event: never counted in
// standings, review queue, monitor totals, or publish blocking.
router.post('/demo/join', ah(async (req, res) => {
  const { username, collegeCode } = req.body || {};
  const result = await join({ username, collegeCode, isDemo: true });

  if (result.error === 'invalid_username' || result.error === 'invalid_college_code') {
    return res.status(400).json({ error: result.error });
  }
  res.json({ token: result.token, state: result.state });
}));

// GET /api/state
router.get('/state', ah(async (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const result = await getStateByToken(token);
  if (result.error === 'invalid_token') return res.status(401).json({ error: result.error });
  res.json(result.state);
}));

// POST /api/begin
router.post('/begin', ah(async (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const result = await beginByToken(token);
  if (result.error === 'invalid_token') return res.status(401).json({ error: result.error });
  res.json(result.state);
}));

// POST /api/submit
router.post('/submit', ah(async (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const { questionId, value } = req.body || {};
  const result = await submitByToken(token, { questionId, value });
  if (result.error === 'invalid_token') return res.status(401).json({ error: result.error });
  res.json(result.state);
}));

router.post('/tab-switch', ah(async (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const participant = await getParticipantByToken(token);
  if (!participant) return res.status(401).json({ error: 'invalid_token' });
  const eventType = req.body?.eventType === 'visibility_hidden' ? 'visibility_hidden' : 'window_blur';
  const since = new Date(Date.now() - 1500).toISOString();
  const { count, error: countError } = await db.from('tab_switch_logs').select('id', { count: 'exact', head: true }).eq('participant_id', participant.participantId).gt('created_at', since);
  if (countError) throw countError;
  if ((count || 0) > 0) return res.json({ ok: true, counted: false });
  const { error: logError } = await db.from('tab_switch_logs').insert({ participant_id: participant.participantId, stage_id: participant.level, event_type: eventType, details: 'Participant left the active competition tab.' });
  if (logError) throw logError;
  const { error: updateError } = await db.from('participants').update({ tab_switches: Number(participant.tabSwitches || 0) + 1, last_seen_at: new Date().toISOString() }).eq('id', participant.participantId).eq('app_code', 'hawkins');
  if (updateError) throw updateError;
  res.json({ ok: true, counted: true });
}));

router.post('/story-phase', ah(async (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const participant = await getParticipantByToken(token);
  if (!participant) return res.status(401).json({ error: 'invalid_token' });
  const phasesByLevel = {
    1: ['field', 'transition1', 'gateIntro'],
    2: ['l1Outro', 'controlRoom', 'transition2'],
    3: ['l2Outro', 'transition3', 'gateRoom'],
  };
  const phase = String(req.body?.phase || '');
  if (!phasesByLevel[participant.level]?.includes(phase)) return res.status(400).json({ error: 'invalid_story_phase' });
  await setParticipantStoryPhase(token, phase);
  res.json({ ok: true, storyPhase: phase });
}));

export default router;
