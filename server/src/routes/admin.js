import { Router } from 'express';
import { listAllParticipants, resetStore } from '../store.js';

const ADMIN_KEY = process.env.ADMIN_KEY || 'hawkins-admin-2026';

const router = Router();

function requireAdmin(req, res, next) {
  const key = req.headers['x-admin-key'];
  if (key !== ADMIN_KEY) {
    return res.status(401).json({ error: 'admin_required' });
  }
  next();
}

router.use(requireAdmin);

// POST /api/admin/reset — wipe participants.json
router.post('/reset', (req, res) => {
  resetStore();
  res.json({ ok: true });
});

// GET /api/admin/overview — all participants + answers + correct flags + score
router.get('/overview', (req, res) => {
  const participants = listAllParticipants().map(p => {
    const correct = p.answers.filter(a => a.correct).length;
    const timeouts = p.answers.filter(a => a.timeout).length;
    return {
      participantId: p.participantId,
      username: p.username,
      collegeCode: p.collegeCode,
      screen: p.screen,
      questionIndex: p.questionIndex,
      answered: p.answers.length,
      correct,
      timeouts,
      score: correct * 10,
      joinedAt: p.joinedAt,
      beganAt: p.beganAt,
      submittedAt: p.submittedAt,
      deadline: p.deadline,
      answers: p.answers,
      // NOTE: token deliberately omitted — never expose credentials in overview
    };
  });

  res.json({
    total: participants.length,
    participants,
    serverTime: Date.now(),
  });
});

export default router;