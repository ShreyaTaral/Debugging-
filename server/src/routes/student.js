import { Router } from 'express';
import {
  join,
  getStateByToken,
  beginByToken,
  submitByToken,
} from '../stateMachine.js';

const router = Router();

function getBearerToken(req) {
  const h = req.headers.authorization || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

// POST /api/join
router.post('/join', (req, res) => {
  const { username, collegeCode } = req.body || {};
  const result = join({ username, collegeCode });

  if (result.error === 'invalid_username' || result.error === 'invalid_college_code') {
    return res.status(400).json({ error: result.error });
  }
  if (result.error === 'duplicate_username') {
    return res.status(409).json({ error: result.error });
  }
  res.json({ token: result.token, state: result.state });
});

// GET /api/state
router.get('/state', (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const result = getStateByToken(token);
  if (result.error === 'invalid_token') return res.status(401).json({ error: result.error });
  res.json(result.state);
});

// POST /api/begin
router.post('/begin', (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const result = beginByToken(token);
  if (result.error === 'invalid_token') return res.status(401).json({ error: result.error });
  res.json(result.state);
});

// POST /api/submit
router.post('/submit', (req, res) => {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  const { questionId, value } = req.body || {};
  const result = submitByToken(token, { questionId, value });
  if (result.error === 'invalid_token') return res.status(401).json({ error: result.error });
  res.json(result.state);
});

export default router;