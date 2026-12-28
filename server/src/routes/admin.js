import { Router } from 'express';
import {
  listAllParticipants,
  resetStore,
  getEventControl,
  setEventStarted,
  resetEventControl,
} from '../store.js';
import { getLevelQuestions } from '../questions.js';
import {
  scoreAnswer,
  getPendingReviewQueue,
  countPendingReviews,
  computeStandings,
} from '../scoring.js';
import { getResults, saveResults, clearResults } from '../results.js';

const ADMIN_KEY = process.env.ADMIN_KEY || 'hawkins-admin-2026';
const router = Router();

function requireAdmin(req, res, next) {
  const key = req.headers['x-admin-key'];
  if (key !== ADMIN_KEY) return res.status(401).json({ error: 'admin_required' });
  next();
}
router.use(requireAdmin);

// POST /api/admin/start — releases the lobby: everyone in lobby moves to ready
router.post('/start', (req, res) => {
  const ctrl = setEventStarted(true);
  res.json({ ok: true, startedAt: ctrl.startedAt });
});

// POST /api/admin/reset — wipe participants + results + lobby state
router.post('/reset', (req, res) => {
  resetStore();
  resetEventControl();
  clearResults();
  res.json({ ok: true });
});

// GET /api/admin/overview
router.get('/overview', (req, res) => {
  const ev = getEventControl();
  const started = !!ev.started;

  const participants = listAllParticipants().map(p => {
    const correct = p.answers.filter(a => a.correct).length;
    const timeouts = p.answers.filter(a => a.timeout).length;
    const pendingReview = p.answers.filter(a => a.pendingReview).length;
    const score = p.answers.reduce((s, a) => s + (a.earned || 0), 0);
    const displayScreen = (!started && p.screen === 'ready') ? 'lobby' : p.screen;

    return {
      participantId: p.participantId,
      username: p.username,
      collegeCode: p.collegeCode,
      screen: displayScreen,
      level: p.level,
      questionIndex: p.questionIndex,
      questionTotal: getLevelQuestions(p.level).length,
      answered: p.answers.length,
      correct,
      timeouts,
      pendingReview,
      score,
      joinedAt: p.joinedAt,
      beganAt: p.beganAt,
      submittedAt: p.submittedAt,
      deadline: p.deadline,
      answers: p.answers,
    };
  });

  res.json({
    total: participants.length,
    pendingReviewTotal: participants.reduce((s, p) => s + p.pendingReview, 0),
    eventStarted: started,
    eventStartedAt: ev.startedAt,
    lobbyCount: participants.filter(p => p.screen === 'lobby').length,
    participants,
    serverTime: Date.now(),
  });
});

router.get('/review', (req, res) => {
  const reveal = req.query.reveal === '1';
  res.json(getPendingReviewQueue({ reveal }));
});

router.post('/score', (req, res) => {
  const { participantId, questionId, earned, note } = req.body || {};
  const result = scoreAnswer({ participantId, questionId, earned, note });

  if (result.error === 'participant_not_found' || result.error === 'answer_not_found') {
    return res.status(404).json(result);
  }
  if (result.error === 'invalid_earned') return res.status(400).json(result);
  if (result.error === 'out_of_range') return res.status(400).json(result);

  res.json(result);
});

router.post('/publish', (req, res) => {
  const force = !!req.body?.force;
  const pending = countPendingReviews();

  if (pending > 0 && !force) {
    return res.status(409).json({ error: 'pending_reviews', pendingCount: pending });
  }

  const standings = computeStandings();
  const results = {
    published: true,
    publishedAt: Date.now(),
    ...standings,
  };
  saveResults(results);
  res.json(results);
});

router.get('/leaderboard', (req, res) => {
  if (req.query.preview === '1') {
    const stored = getResults();
    return res.json({
      published: !!stored?.published,
      preview: true,
      ...computeStandings(),
    });
  }
  const stored = getResults();
  if (!stored?.published) return res.json({ published: false });
  res.json(stored);
});

router.get('/export', (req, res) => {
  const format = (req.query.format || 'json').toLowerCase();

  if (format === 'csv') {
    const stored = getResults();
    const standings = stored?.published ? stored : computeStandings();
    const headers = [
      'rank', 'username', 'collegeCode', 'score', 'totalPossible',
      'correct', 'pendingReview', 'timeouts', 'status',
      'timeTakenMs', 'timeFormatted', 'submittedAt',
    ];
    const esc = (v) => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const r of standings.rows || []) {
      lines.push(headers.map(h => esc(r[h])).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="hawkins-leaderboard.csv"');
    return res.send(lines.join('\n'));
  }

  const participants = listAllParticipants().map(p => {
    const { token, ...rest } = p;
    return rest;
  });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="hawkins-full-export.json"');
  res.send(JSON.stringify({
    exportedAt: Date.now(),
    results: getResults(),
    currentStandings: computeStandings(),
    participants,
  }, null, 2));
});

export default router;