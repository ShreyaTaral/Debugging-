import { listAllParticipants, getParticipantById, saveParticipant } from './store.js';
import { findQuestionById, getAllQuestionsFlat } from './questions.js';

export async function scoreAnswer({ participantId, questionId, earned, note, reviewedBy = null }) {
  const p = await getParticipantById(participantId);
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
  ans.reviewedBy = reviewedBy;
  if (note) ans.reviewNote = String(note).slice(0, 200);

  await saveParticipant(p);
  return { ok: true, participantId, questionId, earned, max, pendingReview: false };
}

export async function getPendingReviewQueue({ reveal = false } = {}) {
  const participants = (await listAllParticipants()).filter(p => !p.isDemo);
  const items = [];

  participants.forEach((p, idx) => {
    p.answers.filter(a => a.pendingReview).forEach(a => {
      const q = findQuestionById(a.questionId);
      const previousAnswer = p.answers.filter(x => x.at < a.at).sort((x, y) => y.at - x.at)[0];
      const elapsedSeconds = previousAnswer
        ? Math.max(0, Math.round((a.at - previousAnswer.at) / 1000))
        : p.beganAt ? Math.max(0, Math.round((a.at - p.beganAt) / 1000)) : null;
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
        elapsedSeconds: (q?.level === 2 || q?.level === 3)
          ? (q?.timeLimitSec ? Math.min(elapsedSeconds ?? q.timeLimitSec, q.timeLimitSec) : elapsedSeconds)
          : null,
        tabSwitchCount: p.tabSwitches || 0,
        tabChanged: (p.tabSwitches || 0) > 0,
        timeout: a.timeout,
      });
    });
  });

  return { pendingCount: items.length, items };
}

export async function countPendingReviews() {
  const participants = (await listAllParticipants()).filter(p => !p.isDemo);
  return participants.reduce(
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

/** AI efficiency tier -> numeric rank (3 = optimal … 1 = inefficient). */
function efficiencyTier(answer) {
  // Authoritative source: ai_efficiency column (migration 007, written by the
  // AI grading Edge Function). Fallback: parse the reviewer comment, which
  // embeds "Efficiency: optimal|acceptable|inefficient".
  const col = answer.aiEfficiency;
  if (col === 'optimal') return 3;
  if (col === 'acceptable') return 2;
  if (col === 'inefficient') return 1;

  const note = answer.reviewNote || '';
  const m = note.match(/Efficiency:\s*(optimal|acceptable|inefficient)/i);
  if (!m) return null;
  const v = m[1].toLowerCase();
  return v === 'optimal' ? 3 : v === 'acceptable' ? 2 : v === 'inefficient' ? 1 : null;
}

export async function computeStandings() {
  const participants = await listAllParticipants();
  const allQ = getAllQuestionsFlat();
  const totalPossible = allQ.reduce((s, q) => s + (q.points || 0), 0);

  const rows = participants.map(p => {
    const score = p.answers.reduce((s, a) => s + (a.earned || 0), 0);
    const correct = p.answers.filter(a => a.correct).length;
    const pendingReview = p.answers.filter(a => a.pendingReview).length;
    const timeouts = p.answers.filter(a => a.timeout).length;
    const timeTakenMs = (p.beganAt && p.submittedAt) ? p.submittedAt - p.beganAt : null;

    // Best AI efficiency tier across this participant's graded answers.
    const tiers = p.answers.map(efficiencyTier).filter(t => t !== null);
    const efficiencyScore = tiers.length ? Math.max(...tiers) : null;
    const efficiencyLabel =
      efficiencyScore === 3 ? 'optimal' :
      efficiencyScore === 2 ? 'acceptable' :
      efficiencyScore === 1 ? 'inefficient' : null;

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
      isDemo: !!p.isDemo,
      efficiency: efficiencyLabel,
      efficiencyScore,
    };
  });

  // Real standings never mix in demo participants.
  const real = rows.filter(r => !r.isDemo);
  const demo = rows.filter(r => r.isDemo);

  const sortRows = (arr) => {
    arr.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      // Tie-break 1: AI-judged logic efficiency (optimal > acceptable > inefficient)
      const ea = a.efficiencyScore ?? 0;
      const eb = b.efficiencyScore ?? 0;
      if (eb !== ea) return eb - ea;
      const at = a.timeTakenMs ?? Number.POSITIVE_INFINITY;
      const bt = b.timeTakenMs ?? Number.POSITIVE_INFINITY;
      if (at !== bt) return at - bt;
      return (a.joinedAt || 0) - (b.joinedAt || 0);
    });
    arr.forEach((r, i) => { r.rank = i + 1; });
  };

  sortRows(real);
  sortRows(demo);

  return {
    generatedAt: Date.now(),
    totalPossible,
    totalParticipants: real.length,
    completed: real.filter(r => r.status === 'completed').length,
    inProgress: real.filter(r => r.status !== 'completed').length,
    top3: real.slice(0, 3),
    rows: real,
    demoRows: demo,
  };
}
