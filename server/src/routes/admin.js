import { Router } from 'express';
import { listAllParticipants, resetStore } from '../store.js';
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

// POST /api/admin/reset — wipe participants + results
router.post('/reset', (req, res) => {
  resetStore();
  clearResults();
  res.json({ ok: true });
});

// GET /api/admin/overview — live monitor
router.get('/overview', (req, res) => {
  const participants = listAllParticipants().map(p => {
    const correct = p.answers.filter(a => a.correct).length;
    const timeouts = p.answers.filter(a => a.timeout).length;
    const pendingReview = p.answers.filter(a => a.pendingReview).length;
    const score = p.answers.reduce((s, a) => s + (a.earned || 0), 0);

    return {
      participantId: p.participantId,
      username: p.username,
      collegeCode: p.collegeCode,
      screen: p.screen,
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
    participants,
    serverTime: Date.now(),
  });
});

// GET /api/admin/review?reveal=1 — blinded pending queue
router.get('/review', (req, res) => {
  const reveal = req.query.reveal === '1';
  res.json(getPendingReviewQueue({ reveal }));
});

// POST /api/admin/score — { participantId, questionId, earned, note? }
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

// POST /api/admin/publish — generate final leaderboard (superadmin action)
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

// GET /api/admin/leaderboard — stored results; ?preview=1 computes live without saving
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

// GET /api/admin/export?format=csv|json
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

  // json — full dump (tokens stripped)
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