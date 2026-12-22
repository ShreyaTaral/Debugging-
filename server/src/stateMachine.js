import { randomUUID } from 'crypto';
import { getLevelQuestions, toPublicQuestion } from './questions.js';
import {
  getParticipantByToken,
  saveParticipant,
  findParticipantByUsername,
} from './store.js';

const GRACE_MS = parseInt(process.env.GRACE_MS || '2000', 10);

// Add entries here as we add levels later
const LEVELS = [
  { n: 1, label: 'LEVEL 1', name: 'HAWKINS LAB', timeSec: 30 },
];

function levelConfig(level) {
  return LEVELS.find(l => l.n === level) || LEVELS[0];
}

/**
 * Lazy catch-up: if the current question's deadline (+grace) has passed,
 * record a timeout for it and advance. Called before every read/write
 * so a tab that was closed mid-question can't cheat — the missed question
 * is marked wrong, next question starts fresh (with new 30s).
 */
function catchUp(record) {
  if (record.screen !== 'quiz') return;
  const levelQuestions = getLevelQuestions(record.level);
  let safety = 0;
  let changed = false;

  while (record.screen === 'quiz' && safety++ < 100) {
    const currentQ = levelQuestions[record.questionIndex];
    if (!currentQ) break;
    if (Date.now() <= record.deadline + GRACE_MS) break;

    record.answers.push({
      questionId: currentQ.id,
      value: null,
      correct: false,
      timeout: true,
      at: record.deadline,
    });

    if (record.questionIndex + 1 >= levelQuestions.length) {
      record.screen = 'submitted';
      record.submittedAt = Date.now();
      record.deadline = null;
    } else {
      record.questionIndex += 1;
      record.deadline = Date.now() + levelConfig(record.level).timeSec * 1000;
    }
    changed = true;
  }

  if (changed) saveParticipant(record);
}

export function join({ username, collegeCode }) {
  if (typeof username !== 'string' || !username.trim()) {
    return { error: 'invalid_username' };
  }
  if (typeof collegeCode !== 'string' || !collegeCode.trim()) {
    return { error: 'invalid_college_code' };
  }

  const u = username.trim().slice(0, 24);
  const c = collegeCode.trim().toUpperCase().slice(0, 12);

  if (findParticipantByUsername(u)) {
    return { error: 'duplicate_username' };
  }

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
    record.screen = 'quiz';
    record.beganAt = Date.now();
    record.deadline = Date.now() + levelConfig(record.level).timeSec * 1000;
    saveParticipant(record);
  }
  // idempotent: if already quiz/submitted, return current state
  return { state: buildState(record) };
}

export function submitByToken(token, { questionId, value }) {
  const record = getParticipantByToken(token);
  if (!record) return { error: 'invalid_token' };
  catchUp(record);

  if (record.screen !== 'quiz') return { state: buildState(record) };

  const levelQuestions = getLevelQuestions(record.level);
  const currentQ = levelQuestions[record.questionIndex];
  if (!currentQ) return { state: buildState(record) };

  // stale submit — client out of sync; just resend current state
  if (questionId !== currentQ.id) return { state: buildState(record) };

  // already answered — idempotent
  if (record.answers.some(a => a.questionId === currentQ.id)) {
    return { state: buildState(record) };
  }

  const now = Date.now();
  const withinGrace = now <= record.deadline + GRACE_MS;
  const hasValue = value !== null && value !== undefined;

  let stored = null;
  let correct = false;
  let timeout = false;

  if (!withinGrace || !hasValue) {
    timeout = true;
    stored = null;
    correct = false;
  } else if (currentQ.type === 'mcq') {
    stored = value;
    correct = stored === currentQ.correctIndex;
  } else {
    // future: shortcode/longcode → store verbatim, correct stays false (manual review)
    stored = value;
  }

  record.answers.push({
    questionId: currentQ.id,
    value: stored,
    correct,
    timeout,
    at: now,
  });

  if (record.questionIndex + 1 >= levelQuestions.length) {
    record.screen = 'submitted';
    record.submittedAt = now;
    record.deadline = null;
  } else {
    record.questionIndex += 1;
    record.deadline = now + levelConfig(record.level).timeSec * 1000;
  }

  saveParticipant(record);
  return { state: buildState(record) };
}

function buildState(record) {
  const cfg = levelConfig(record.level);
  const levelQuestions = getLevelQuestions(record.level);

  let question = null;
  if (record.screen === 'ready' || record.screen === 'quiz') {
    const q = levelQuestions[record.questionIndex];
    if (q) question = toPublicQuestion(q);
  }

  return {
    screen: record.screen,
    level: record.level,
    levelLabel: cfg.label,
    levelName: cfg.name,
    questionIndex: record.questionIndex,
    questionTotal: levelQuestions.length,
    timeLimitSec: cfg.timeSec,
    question,
    deadline: record.deadline,
    remainingMs: record.deadline ? Math.max(0, record.deadline - Date.now()) : null,
    answeredCount: record.answers.length,
    participant: {
      username: record.username,
      collegeCode: record.collegeCode,
    },
  };
}