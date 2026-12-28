import { randomUUID } from 'crypto';
import { getLevelQuestions, toPublicQuestion } from './questions.js';

import {
  getParticipantByToken,
  saveParticipant,
  findParticipantByUsername,
  isEventStarted,
} from './store.js';

const GRACE_MS = parseInt(process.env.GRACE_MS || '2000', 10);

const LEVELS = [
  { n: 1, label: 'LEVEL 1', name: 'HAWKINS LAB', timeSec: 30 },
  { n: 2, label: 'LEVEL 2', name: 'THE UPSIDE DOWN', timeSec: 180 },
  { n: 3, label: 'LEVEL 3', name: 'THE DEMOGORGON', timeSec: 600 },
];

function levelConfig(level) {
  return LEVELS.find(l => l.n === level) || LEVELS[0];
}

function nextLevelConfig(level) {
  return LEVELS.find(l => l.n === level + 1) || null;
}

/**
 * Called after a question is answered (or timed out).
 * - more questions in this level → next question, new deadline
 * - last question of level, next level exists → screen 'ready' for that level
 *   (same transition-over-quiz pattern as L1; client calls /api/begin after)
 * - last question of last level → 'submitted'
 */
function advanceAfterQuestion(record, now) {
  const cfg = levelConfig(record.level);
  const questions = getLevelQuestions(record.level);
  const isLast = record.questionIndex + 1 >= questions.length;

  if (!isLast) {
    record.questionIndex += 1;
    record.deadline = now + cfg.timeSec * 1000;
    record.screen = 'quiz';
    return;
  }

  const next = nextLevelConfig(record.level);
  if (next) {
    record.level = next.n;
    record.questionIndex = 0;
    record.screen = 'ready';
    record.deadline = null;
  } else {
    record.screen = 'submitted';
    record.submittedAt = now;
    record.deadline = null;
  }
}

function catchUp(record) {
  if (record.screen !== 'quiz') return;
  const questions = getLevelQuestions(record.level);
  let safety = 0;
  let changed = false;

  while (record.screen === 'quiz' && safety++ < 100) {
    const currentQ = questions[record.questionIndex];
    if (!currentQ) break;
    if (Date.now() <= record.deadline + GRACE_MS) break;

    record.answers.push({
      questionId: currentQ.id,
      value: null,
      correct: false,
      timeout: true,
      pendingReview: false,
      pointsPossible: currentQ.points || 0,
      earned: 0,
      at: record.deadline,
    });

    advanceAfterQuestion(record, Date.now());
    changed = true;
  }

  if (changed) saveParticipant(record);
}

export function join({ username, collegeCode }) {
  if (typeof username !== 'string' || !username.trim()) return { error: 'invalid_username' };
  if (typeof collegeCode !== 'string' || !collegeCode.trim()) return { error: 'invalid_college_code' };

  const u = username.trim().slice(0, 24);
  const c = collegeCode.trim().toUpperCase().slice(0, 12);

  if (findParticipantByUsername(u)) return { error: 'duplicate_username' };

  const record = {
    participantId: randomUUID(),
    username: u,
    collegeCode: c,
    token: randomUUID(),
    screen: 'ready',
    level: 1,
    questionIndex: 0,
    deadline: null,
    answers: [],
    joinedAt: Date.now(),
    beganAt: null,
    submittedAt: null,
    disqualified: false,
  };

  saveParticipant(record);
  return { token: record.token, state: buildState(record) };
}

export function getStateByToken(token) {
  const record = getParticipantByToken(token);
  if (!record) return { error: 'invalid_token' };
  catchUp(record);
  return { state: buildState(record) };
}

export function beginByToken(token) {
  const record = getParticipantByToken(token);
  if (!record) return { error: 'invalid_token' };
  catchUp(record);

  if (record.screen === 'ready') {
    if (!isEventStarted()) return { state: buildState(record) };
    record.screen = 'quiz';
    if (!record.beganAt) record.beganAt = Date.now();
    record.deadline = Date.now() + levelConfig(record.level).timeSec * 1000;
    saveParticipant(record);
  }

  return { state: buildState(record) };
}

export function submitByToken(token, { questionId, value }) {
  const record = getParticipantByToken(token);
  if (!record) return { error: 'invalid_token' };
  catchUp(record);

  if (record.screen !== 'quiz') return { state: buildState(record) };

  const questions = getLevelQuestions(record.level);
  const currentQ = questions[record.questionIndex];
  if (!currentQ) return { state: buildState(record) };

  if (questionId !== currentQ.id) return { state: buildState(record) };
  if (record.answers.some(a => a.questionId === currentQ.id)) {
    return { state: buildState(record) };
  }

  const now = Date.now();
  const withinGrace = now <= record.deadline + GRACE_MS;

  const hasValue =
    value !== null &&
    value !== undefined &&
    !(typeof value === 'string' && value.trim().length === 0);

  let stored = null;
  let correct = false;
  let timeout = false;
  let pendingReview = false;
  let earned = 0;

  if (!withinGrace || !hasValue) {
    timeout = true;
    stored = null;
  } else if (currentQ.type === 'mcq') {
    stored = value;
    correct = stored === currentQ.correctIndex;
    earned = correct ? (currentQ.points || 0) : 0;
  } else {
    // shortcode / longcode → store verbatim for manual review
    stored = typeof value === 'string' ? value : String(value);
    pendingReview = true;
  }

  record.answers.push({
    questionId: currentQ.id,
    value: stored,
    correct,
    timeout,
    pendingReview,
    pointsPossible: currentQ.points || 0,
    earned,
    at: now,
  });

  advanceAfterQuestion(record, now);
  saveParticipant(record);
  return { state: buildState(record) };
}

function buildState(record) {
  const cfg = levelConfig(record.level);
  const questions = getLevelQuestions(record.level);
  const started = isEventStarted();

  let screen = record.screen;
  if (screen === 'ready' && !started) screen = 'lobby';

  let question = null;
  if (screen !== 'lobby' && (record.screen === 'ready' || record.screen === 'quiz')) {
    const q = questions[record.questionIndex];
    if (q) question = toPublicQuestion(q);
  }

  return {
    screen,
    level: record.level,
    levelLabel: cfg.label,
    levelName: cfg.name,
    questionIndex: record.questionIndex,
    questionTotal: questions.length,
    timeLimitSec: cfg.timeSec,
    question,
    deadline: record.deadline,
    remainingMs: record.deadline ? Math.max(0, record.deadline - Date.now()) : null,
    answeredCount: record.answers.length,
    participant: { username: record.username, collegeCode: record.collegeCode },
  };
}