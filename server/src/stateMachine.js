import { randomUUID } from 'crypto';
import { getLevelQuestions, toPublicQuestion } from './questions.js';
import { hashPin, isPinSet, isValidPin, verifyPin } from './pin.js';

import {
  getParticipantByToken,
  getParticipantByUsername,
  getRecoveryPinHash,
  saveParticipant,
  findParticipantByUsername,
  isEventStarted,
  touchParticipantIfStale,
} from './store.js';

const GRACE_MS = parseInt(process.env.GRACE_MS || '2000', 10);
// A session whose owner hasn't been seen for this long is considered dead
// (crashed/closed) and may re-login from any device.
const STALE_MS = 45000;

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

function questionsFor(record) {
  const questions = getLevelQuestions(record.level);
  if (!record.isDemo) return questions;
  return questions.slice(0, record.level === 1 ? 2 : 1);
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
  const questions = questionsFor(record);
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
    record.storyPhase = next.n === 2 ? 'l1Outro' : 'l2Outro';
    record.questionIndex = 0;
    record.screen = 'ready';
    record.deadline = null;
  } else {
    record.screen = 'submitted';
    record.submittedAt = now;
    record.deadline = null;
  }
}

async function catchUp(record) {
  if (record.screen !== 'quiz') return;
  const questions = questionsFor(record);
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

  // Crash-window self-heal: if the persisted index still points at a question
  // that already has an answer (answer INSERT succeeded but the index UPDATE
  // was lost), advance past it so the participant is never stuck.
  safety = 0;
  while (record.screen === 'quiz' && safety++ < 100) {
    const currentQ = questions[record.questionIndex];
    if (!currentQ) break;
    if (record.answers.some(a => a.questionId === currentQ.id)) {
      advanceAfterQuestion(record, Date.now());
      changed = true;
      continue;
    }
    break;
  }

  if (changed) await saveParticipant(record);
}

// The DEMO- roll prefix is reserved (DB CHECK: is_demo => roll LIKE 'DEMO-%'),
// so real participants must never use it — and demo rolls always carry it.
const DEMO_PREFIX = /^demo-/i;

export async function join({ username, collegeCode, isDemo = false, pin }) {
  if (typeof username !== 'string' || !username.trim()) return { error: 'invalid_username' };
  if (typeof collegeCode !== 'string' || !collegeCode.trim()) return { error: 'invalid_college_code' };

  // Optional Recovery PIN (4-8 digits) — lets the participant log back in from
  // another device after a crash. Demo sessions don't need one.
  let pinHash = null;
  if (!isDemo && pin != null && String(pin).trim() !== '') {
    if (!isValidPin(pin)) return { error: 'invalid_pin_format' };
    pinHash = hashPin(pin);
  }

  let handle = username.trim().slice(0, 24);
  const c = collegeCode.trim().toUpperCase().slice(0, 12);

  if (DEMO_PREFIX.test(handle)) {
    // Real participants can't squat the demo namespace; demo joins drop any
    // typed prefix so the stored roll is always DEMO-<handle>.
    if (!isDemo) return { error: 'reserved_username' };
    handle = handle.replace(DEMO_PREFIX, '').trim() || 'player';
  }

  let stored;
  if (isDemo) {
    // Free demo never collides with real rolls, and duplicate handles inside
    // the demo namespace are auto-uniquified instead of rejected.
    stored = null;
    for (let i = 0; i < 6 && !stored; i++) {
      const suffix = i === 0 ? '' : `-${Math.random().toString(36).slice(2, 5)}`;
      const candidate = `DEMO-${handle}${suffix}`.slice(0, 24);
      if (!(await findParticipantByUsername(candidate))) stored = candidate;
    }
    stored = stored || `DEMO-${Date.now().toString(36).slice(-6)}`;
  } else {
    stored = handle;
    if (await findParticipantByUsername(stored)) return { error: 'duplicate_username' };
  }

  const record = {
    participantId: randomUUID(),
    username: stored,
    collegeCode: c,
    token: randomUUID(),
    screen: 'ready',
    storyPhase: 'field',
    level: 1,
    questionIndex: 0,
    deadline: null,
    answers: [],
    joinedAt: Date.now(),
    beganAt: null,
    submittedAt: null,
    disqualified: false,
    isDemo: !!isDemo,
    ...(pinHash ? { pinHash } : {}),
  };

  await saveParticipant(record);
  return { token: record.token, state: buildState(record) };
}

export async function getStateByToken(token) {
  const record = await getParticipantByToken(token);
  if (!record) return { error: 'invalid_token' };
  // Heartbeat (throttled to 15s) so the 45s staleness rule behind re-login
  // reflects real client activity.
  touchParticipantIfStale(record.participantId, record.lastSeenAt);
  await catchUp(record);
  return { state: buildState(record) };
}

/**
 * Re-login by IDENTITY after a crash, closed tab, or on another device.
 *
 * Rules (mirrors the reference app's waiting-time recovery, with crash support):
 *   - name + college code must match the enrolled participant
 *   - allowed when: same device (previousToken matches), admin released the
 *     lock (Emergency Unlock), or the old session is stale (>45s silent)
 *   - blocked only while another session is LIVE — that protects saved
 *     answers from two devices writing at once
 *   - a set Recovery PIN is required for any device that isn't already
 *     holding the session
 *
 * All progress lives in Postgres, so re-login restores the exact screen,
 * question index and deadline — nothing is lost.
 */
export async function rejoin({ username, collegeCode, pin, previousToken }) {
  if (typeof username !== 'string' || !username.trim()) return { error: 'invalid_username' };
  if (typeof collegeCode !== 'string' || !collegeCode.trim()) return { error: 'invalid_college_code' };

  const rec = await getParticipantByUsername(username.trim());
  if (!rec) return { error: 'unknown_participant' };
  if (String(rec.collegeCode || '').toUpperCase() !== collegeCode.trim().toUpperCase()) {
    return { error: 'identity_mismatch' };
  }

  const now = Date.now();
  const sameDevice = !!previousToken && previousToken === rec.token;
  const released = !rec.token;
  const stale = !rec.lastSeenAt || now - rec.lastSeenAt > STALE_MS;

  if (!sameDevice && !released && !stale) return { error: 'duplicate_login' };

  // A set Recovery PIN still gates any device that isn't already holding the
  // session — including after Emergency Unlock (admins clear it with clearPin).
  if (!sameDevice) {
    const pinHash = await getRecoveryPinHash(rec.participantId);
    if (isPinSet(pinHash) && !verifyPin(pin, pinHash)) return { error: 'invalid_pin' };
  }

  rec.token = randomUUID();
  await saveParticipant(rec); // rebind token + refresh last_seen_at
  await catchUp(rec);         // record any timers that expired while away
  return { token: rec.token, state: buildState(rec) };
}

export async function beginByToken(token) {
  const record = await getParticipantByToken(token);
  if (!record) return { error: 'invalid_token' };
  await catchUp(record);

  if (record.screen === 'ready') {
    // The free demo is always playable — only the real event waits for the
    // admin to release the lobby.
    if (!record.isDemo && !isEventStarted()) return { state: buildState(record) };
    record.screen = 'quiz';
    if (!record.beganAt) record.beganAt = Date.now();
    record.deadline = Date.now() + levelConfig(record.level).timeSec * 1000;
    await saveParticipant(record);
  }

  return { state: buildState(record) };
}

export async function submitByToken(token, { questionId, value }) {
  const record = await getParticipantByToken(token);
  if (!record) return { error: 'invalid_token' };
  await catchUp(record);

  if (record.screen !== 'quiz') return { state: buildState(record) };

  const questions = questionsFor(record);
  const currentQ = questions[record.questionIndex];
  if (!currentQ) return { state: buildState(record) };

  if (questionId !== currentQ.id) return { state: buildState(record) };

  // Already answered (e.g. double-click or crash replay): advance, never re-score.
  if (record.answers.some(a => a.questionId === currentQ.id)) {
    advanceAfterQuestion(record, Date.now());
    await saveParticipant(record);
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
    // shortcode / longcode → store verbatim for manual/AI review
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
  await saveParticipant(record);
  return { state: buildState(record) };
}

function buildState(record) {
  const cfg = levelConfig(record.level);
  const questions = questionsFor(record);
  const started = isEventStarted();

  let screen = record.screen;
  // Demo participants never sit in the event lobby — they play on demand.
  if (screen === 'ready' && !started && !record.isDemo) screen = 'lobby';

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
    participant: {
      username: record.username,
      collegeCode: record.collegeCode,
      isDemo: !!record.isDemo,
    },
    storyPhase: record.storyPhase || (record.level === 2 ? 'l1Outro' : record.level === 3 ? 'l2Outro' : 'field'),
  };
}
