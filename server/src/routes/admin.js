import { Router } from 'express';
import { listAllParticipants, resetStore } from '../store.js';

const ADMIN_KEY = process.env.ADMIN_KEY || 'hawkins-admin-2026';
const router = Router();

function requireAdmin(req, res, next) {
  const key = req.headers['x-admin-key'];
  if (key !== ADMIN_KEY) return res.status(401).json({ error: 'admin_required' });
  next();
}

router.use(requireAdmin);

router.post('/reset', (req, res) => {
  resetStore();
  res.json({ ok: true });
});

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

  res.json({ total: participants.length, participants, serverTime: Date.now() });
});

export default router;