// ============================================================================
// Hawkins gateway store — Supabase-backed (replaces the JSON-file store).
//
// Design:
//   * Participants + submissions are READ FRESH from Postgres on every request
//     (stateless) so data survives server crashes, restarts, and device
//     relogins — and so writes made elsewhere (AI grading Edge Function) are
//     always visible immediately.
//   * Event control (lobby switch) and published results are tiny single rows
//     cached in memory at boot and write-through on change (they are only
//     mutated by admin actions).
//   * The public API keeps the same names/semantics as the old store.js so
//     stateMachine.js / scoring.js stay recognizable, but is now async.
// ============================================================================
import { db } from './db.js';
import { findQuestionById, getUuidByExt, getJsonByUuid, getSeqByExt } from './questions.js';

const APP = 'hawkins';

function ms(v) {
  return v == null ? null : new Date(v).getTime();
}

function iso(v) {
  return v == null ? null : new Date(v).toISOString();
}

// ---------------------------------------------------------------------------
// Answer <-> submission row mapping
// ---------------------------------------------------------------------------
function subToAnswer(sub) {
  const q = getJsonByUuid(sub.question_id);
  if (!q) return null;

  const timeout = sub.status === 'auto_submitted';
  const isMcq = q.type === 'mcq';

  return {
    questionId: q.id,
    value: isMcq ? sub.selected_option_index : sub.submitted_code,
    correct: sub.is_correct === true,
    timeout,
    pendingReview: !isMcq && !timeout && sub.marks_awarded === null,
    pointsPossible: q.points || 0,
    earned: sub.marks_awarded == null ? 0 : Number(sub.marks_awarded),
    at: ms(sub.submitted_at) ?? 0,
    ...(sub.reviewer_comment ? { reviewNote: String(sub.reviewer_comment).slice(0, 200) } : {}),
    ...(sub.reviewed_at ? { reviewedAt: ms(sub.reviewed_at) } : {}),
    ...(sub.reviewed_by ? { reviewedBy: sub.reviewed_by } : {}),
    ...(sub.ai_efficiency ? { aiEfficiency: sub.ai_efficiency } : {}),
    _seq: getSeqByExt(q.id),
  };
}

function answerToRow(record, a) {
  const q = findQuestionById(a.questionId);
  const uuid = getUuidByExt(a.questionId);
  if (!q || !uuid) return null;

  const isMcq = q.type === 'mcq';
  return {
    participant_id: record.participantId,
    stage_id: q.level,
    question_id: uuid,
    selected_option_index: isMcq && typeof a.value === 'number' ? a.value : null,
    submitted_code: !isMcq && typeof a.value === 'string' ? a.value : null,
    language: String(q.language || 'python').toLowerCase(),
    status: a.timeout ? 'auto_submitted' : 'submitted',
    is_correct: isMcq ? !!a.correct : null,
    marks_awarded: a.pendingReview ? null : (a.earned ?? 0),
    reviewer_comment: a.reviewNote ?? null,
    reviewed_by: a.reviewedBy ?? null,
    reviewed_at: iso(a.reviewedAt) ?? null,
    submitted_at: iso(a.at) ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function rowToRecord(row, subs) {
  const answers = (subs || [])
    .map(subToAnswer)
    .filter(Boolean)
    .sort((x, y) => (x._seq ?? 0) - (y._seq ?? 0));
  for (const a of answers) delete a._seq;

  return {
    participantId: row.id,
    username: row.roll_number,
    collegeCode: row.team_name,
    token: row.active_session_token,
    screen: row.screen,
    storyPhase: row.story_phase || null,
    level: row.level,
    questionIndex: row.question_index,
    deadline: ms(row.deadline_at),
    answers,
    joinedAt: ms(row.registered_at),
    beganAt: ms(row.began_at),
    submittedAt: ms(row.submitted_at),
    disqualified: !!row.is_disqualified,
    tabSwitches: Number(row.tab_switches || 0),
    isDemo: !!row.is_demo,
    lastSeenAt: ms(row.last_seen_at),
  };
}

async function loadSubsForIds(ids) {
  if (!ids.length) return new Map();
  const { data, error } = await db
    .from('submissions')
    .select('*')
    .in('participant_id', ids)
    .limit(5000);
  if (error) throw error;

  const map = new Map();
  for (const s of data || []) {
    if (!map.has(s.participant_id)) map.set(s.participant_id, []);
    map.get(s.participant_id).push(s);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
export async function loadStore() {
  const { count, error } = await db
    .from('participants')
    .select('*', { count: 'exact', head: true })
    .eq('app_code', APP);
  if (error) throw error;
  console.log(`[hawkins] Supabase store ready — ${count ?? 0} participant(s) on record`);
}

// ---------------------------------------------------------------------------
// Participants (stateless reads)
// ---------------------------------------------------------------------------
export async function getParticipantByToken(token) {
  if (!token) return null;
  const { data, error } = await db
    .from('participants')
    .select('*')
    .eq('app_code', APP)
    .eq('active_session_token', token)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const subs = await loadSubsForIds([data.id]);
  return rowToRecord(data, subs.get(data.id));
}

export async function setParticipantStoryPhase(token, phase) {
  const { error } = await db
    .from('participants')
    .update({ story_phase: phase, last_seen_at: new Date().toISOString() })
    .eq('app_code', APP)
    .eq('active_session_token', token);
  if (error) throw error;
}

export async function getParticipantById(id) {
  const { data, error } = await db
    .from('participants')
    .select('*')
    .eq('app_code', APP)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const subs = await loadSubsForIds([data.id]);
  return rowToRecord(data, subs.get(data.id));
}

export async function findParticipantByUsername(username) {
  const u = String(username || '').trim().toLowerCase();
  if (!u) return null;
  // roll_number is globally unique in Postgres (shared table) — the duplicate
  // check must consider every app's rows, not just this gateway's.
  const { data, error } = await db
    .from('participants')
    .select('id, roll_number')
    .limit(1000);
  if (error) throw error;
  const hit = (data || []).find((r) => String(r.roll_number).toLowerCase() === u);
  return hit ? { participantId: hit.id, username: hit.roll_number } : null;
}

/** Full record (with answers) for a Hawkins participant, looked up by roll. */
export async function getParticipantByUsername(username) {
  const u = String(username || '').trim().toLowerCase();
  if (!u) return null;
  const { data, error } = await db
    .from('participants')
    .select('*')
    .eq('app_code', APP)
    .limit(1000);
  if (error) throw error;
  const row = (data || []).find((r) => String(r.roll_number).toLowerCase() === u);
  if (!row) return null;
  const subs = await loadSubsForIds([row.id]);
  return rowToRecord(row, subs.get(row.id));
}

/**
 * Admin Emergency Unlock: release the device lock so the participant can log
 * back in from a fresh device. Optionally clears a forgotten Recovery PIN.
 */
export async function releaseSession(participantId, { clearPin = false } = {}) {
  const patch = {
    active_session_token: null,
    session_locked: false,
    is_online: false,
    last_seen_at: new Date().toISOString(),
  };
  if (clearPin) patch.recovery_pin_hash = null;
  const { error } = await db
    .from('participants')
    .update(patch)
    .eq('id', participantId)
    .eq('app_code', APP);
  if (error) throw error;
}

export async function getRecoveryPinHash(participantId) {
  const { data, error } = await db
    .from('participants')
    .select('recovery_pin_hash')
    .eq('id', participantId)
    .maybeSingle();
  if (error) throw error;
  return data?.recovery_pin_hash ?? null;
}

/**
 * Heartbeat: refresh last_seen_at at most every 15s so the re-login staleness
 * rule (45s) reflects real client activity without hammering the DB.
 */
export async function touchParticipantIfStale(participantId, lastSeenAt) {
  if (lastSeenAt && Date.now() - lastSeenAt < 15000) return;
  const { error } = await db
    .from('participants')
    .update({ last_seen_at: new Date().toISOString(), is_online: true })
    .eq('id', participantId)
    .eq('app_code', APP);
  if (error) console.error('[hawkins] heartbeat failed:', error.message);
}

export async function listAllParticipants() {
  const { data: rows, error } = await db
    .from('participants')
    .select('*')
    .eq('app_code', APP)
    .order('registered_at', { ascending: true })
    .limit(1000);
  if (error) throw error;

  const subs = await loadSubsForIds(rows.map((r) => r.id));
  return rows.map((r) => rowToRecord(r, subs.get(r.id)));
}

// ---------------------------------------------------------------------------
// Participants (writes)
//   1. Insert any answers not yet persisted (ON CONFLICT DO NOTHING guards
//      double-submits and makes crash-replay safe).
//   2. Update review fields for already-graded code answers (manual grading).
//   3. Upsert the participant row (screen / level / index / deadline …).
// ---------------------------------------------------------------------------
export async function saveParticipant(record) {
  const rows = (record.answers || [])
    .map((a) => answerToRow(record, a))
    .filter(Boolean);

  const fresh = rows.filter((r) => r.status !== undefined);
  if (fresh.length) {
    const { error } = await db
      .from('submissions')
      .upsert(fresh, { onConflict: 'participant_id,question_id', ignoreDuplicates: true });
    if (error) throw error;

    // Persist manual/AI review outcomes for code answers (marks start NULL).
    const reviewed = fresh.filter(
      (r) =>
        r.marks_awarded !== null &&
        r.selected_option_index === null &&
        r.submitted_code !== null
    );
    if (reviewed.length) {
      const { error: upErr } = await db.from('submissions').upsert(reviewed, {
        onConflict: 'participant_id,question_id',
        ignoreDuplicates: false,
      });
      if (upErr) throw upErr;
    }
  }

  const { error } = await db.from('participants').upsert(
    {
      id: record.participantId,
      app_code: APP,
      name: record.username,
      roll_number: record.username,
      team_name: record.collegeCode,
      active_session_token: record.token,
      session_locked: true,
      // Only present on the join write — never round-tripped through records,
      // so ordinary saves can't clobber a set PIN.
      ...(record.pinHash ? { recovery_pin_hash: record.pinHash } : {}),
      is_demo: !!record.isDemo,
      screen: record.screen,
      story_phase: record.storyPhase || 'field',
      level: record.level,
      question_index: record.questionIndex,
      deadline_at: iso(record.deadline),
      began_at: iso(record.beganAt),
      submitted_at: iso(record.submittedAt),
      registered_at: iso(record.joinedAt) ?? new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      is_online: true,
    },
    { onConflict: 'id' }
  );
  if (error) throw error;
}

export async function resetStore() {
  // Reset clears the REAL event only — free-demo participants are wiped
  // separately via wipeDemo() so demo traffic never touches event data.
  const { data: ids, error } = await db
    .from('participants')
    .select('id')
    .eq('app_code', APP)
    .eq('is_demo', false)
    .limit(1000);
  if (error) throw error;

  if (ids?.length) {
    const { error: delErr } = await db
      .from('participants')
      .delete()
      .in(
        'id',
        ids.map((r) => r.id)
      );
    if (delErr) throw delErr;
  }
  console.log('[hawkins] store reset — real participants removed (demo kept)');
}

/** Remove every free-demo participant (submissions cascade). Returns count. */
export async function wipeDemo() {
  const { data: ids, error } = await db
    .from('participants')
    .select('id')
    .eq('app_code', APP)
    .eq('is_demo', true)
    .limit(1000);
  if (error) throw error;

  const n = ids?.length || 0;
  if (n) {
    const { error: delErr } = await db
      .from('participants')
      .delete()
      .in(
        'id',
        ids.map((r) => r.id)
      );
    if (delErr) throw delErr;
  }
  console.log(`[hawkins] demo wiped — ${n} demo participant(s) removed`);
  return n;
}

/** How many free-demo participants exist right now. */
export async function countDemoParticipants() {
  const { count, error } = await db
    .from('participants')
    .select('*', { count: 'exact', head: true })
    .eq('app_code', APP)
    .eq('is_demo', true);
  if (error) throw error;
  return count ?? 0;
}

// ---------------------------------------------------------------------------
// Event control (cached single row — lobby release switch)
// ---------------------------------------------------------------------------
let eventControl = { started: false, startedAt: null };

export async function loadEventControl() {
  const { data, error } = await db.from('hawkins_event_control').select('*').eq('id', true).maybeSingle();
  if (error) throw error;
  eventControl = {
    started: !!data?.started,
    startedAt: data?.started_at ? ms(data.started_at) : null,
  };
  console.log(`[hawkins] event control loaded — started: ${eventControl.started}`);
}

export function isEventStarted() {
  return !!eventControl.started;
}

export function getEventControl() {
  return { ...eventControl };
}

export async function setEventStarted(started) {
  eventControl = {
    started: !!started,
    startedAt: started ? eventControl.startedAt || Date.now() : null,
  };
  const { error } = await db
    .from('hawkins_event_control')
    .upsert(
      {
        id: true,
        started: eventControl.started,
        started_at: iso(eventControl.startedAt),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  if (error) throw error;
  return { ...eventControl };
}

export async function resetEventControl() {
  eventControl = { started: false, startedAt: null };
  const { error } = await db
    .from('hawkins_event_control')
    .upsert(
      { id: true, started: false, started_at: null, updated_at: new Date().toISOString() },
      { onConflict: 'id' }
    );
  if (error) throw error;
}
