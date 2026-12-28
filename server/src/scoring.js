import { listAllParticipants, getParticipantById, saveParticipant } from './store.js';
import { findQuestionById, getAllQuestionsFlat } from './questions.js';

export function scoreAnswer({ participantId, questionId, earned, note }) {
  const p = getParticipantById(participantId);
  if (!p) return { error: 'participant_not_found' };

  const ans = p.answers.find(a => a.questionId === questionId);
  if (!ans) return { error: 'answer_not_found' };

  const q = findQuestionById(questionId);
  const max = ans.pointsPossible ?? q?.points ?? 0;

  if (typeof earned !== 'number' || !Number.isInteger(earned)) {
    return { error: 'invalid_earned' };
  }
  if (earned < 0 || earned > max) {
    return { error: 'out_of_range', max };
  }

  ans.earned = earned;
  ans.pendingReview = false;
  ans.reviewedAt = Date.now();
  if (note) ans.reviewNote = String(note).slice(0, 200);

  saveParticipant(p);
  return { ok: true, participantId, questionId, earned, max, pendingReview: false };
}

export function getPendingReviewQueue({ reveal = false } = {}) {
  const participants = listAllParticipants();
  const items = [];

  participants.forEach((p, idx) => {
    p.answers.filter(a => a.pendingReview).forEach(a => {
      const q = findQuestionById(a.questionId);
      items.push({
        participantId: p.participantId,
        participantLabel: reveal ? p.username : `#${idx + 1}`,
        username: reveal ? p.username : undefined,
        collegeCode: reveal ? p.collegeCode : undefined,
        questionId: a.questionId,
        level: q?.level,
        language: q?.language,
        prompt: q?.prompt,
        buggyCode: q?.buggyCode,
        errorLine: q?.errorLine,
        referenceFix: q?.referenceFix,
        studentAnswer: a.value,
        pointsPossible: a.pointsPossible ?? q?.points ?? 0,
        answeredAt: a.at,
        timeout: a.timeout,
      });
    });
  });

  return { pendingCount: items.length, items };
}

export function countPendingReviews() {
  return listAllParticipants().reduce(
    (s, p) => s + p.answers.filter(a => a.pendingReview).length,
    0
  );
}

function fmtMs(ms) {
  if (ms == null) return null;
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}

export function computeStandings() {
  const participants = listAllParticipants();
  const allQ = getAllQuestionsFlat();
  const totalPossible = allQ.reduce((s, q) => s + (q.points || 0), 0);

  const rows = participants.map(p => {
    const score = p.answers.reduce((s, a) => s + (a.earned || 0), 0);
    const correct = p.answers.filter(a => a.correct).length;
    const pendingReview = p.answers.filter(a => a.pendingReview).length;
    const timeouts = p.answers.filter(a => a.timeout).length;
    const timeTakenMs = (p.beganAt && p.submittedAt) ? p.submittedAt - p.beganAt : null;

    return {
      participantId: p.participantId,
      username: p.username,
      collegeCode: p.collegeCode,
      score,
      totalPossible,
      correct,
      timeouts,
      pendingReview,
      status: p.screen === 'submitted' ? 'completed' : 'in_progress',
      level: p.level,
      questionIndex: p.questionIndex,
      answered: p.answers.length,
      timeTakenMs,
      timeFormatted: fmtMs(timeTakenMs),
      joinedAt: p.joinedAt,
      beganAt: p.beganAt,
      submittedAt: p.submittedAt,
    };
  });

  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const at = a.timeTakenMs ?? Number.POSITIVE_INFINITY;
    const bt = b.timeTakenMs ?? Number.POSITIVE_INFINITY;
    if (at !== bt) return at - bt;
    return (a.joinedAt || 0) - (b.joinedAt || 0);
  });

  rows.forEach((r, i) => { r.rank = i + 1; });

  return {
    generatedAt: Date.now(),
    totalPossible,
    totalParticipants: rows.length,
    completed: rows.filter(r => r.status === 'completed').length,
    inProgress: rows.filter(r => r.status !== 'completed').length,
    top3: rows.slice(0, 3),
    rows,
  };
}