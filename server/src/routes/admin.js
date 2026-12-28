import { Router } from 'express';
import {
  listAllParticipants,
  resetStore,
  wipeDemo,
  getEventControl,
  setEventStarted,
  resetEventControl,
} from '../store.js';
import { getLevelQuestions, getAllQuestionsFlat, saveQuestions } from '../questions.js';
import {
  scoreAnswer,
  getPendingReviewQueue,
  countPendingReviews,
  computeStandings,
} from '../scoring.js';
import { getResults, saveResults, clearResults } from '../results.js';
import { gradeAnswer, gradeAllPending, isAiGradingConfigured } from '../aiGrade.js';
import { getParticipantByUsername, releaseSession } from '../store.js';
import { db } from '../db.js';

const router = Router();

function ah(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/**
 * Admin auth — `Authorization: Bearer <supabase access token>` validated
 * against the `admins` table (roles: super_admin | admin). Tokens are issued
 * by /api/admin/login (see adminAuth.js).
 */
async function requireAdmin(req, res, next) {
  try {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      const token = auth.slice(7).trim();
      const { data, error } = await db.auth.getUser(token);
      if (error || !data?.user) {
        return res.status(401).json({ error: 'admin_required' });
      }
      const { data: adminRow, error: rowErr } = await db
        .from('admins')
        .select('user_id, email, display_name, role, is_active')
        .eq('user_id', data.user.id)
        .maybeSingle();
      if (rowErr) throw rowErr;
      if (!adminRow || !adminRow.is_active) {
        return res.status(403).json({ error: 'admin_required' });
      }
      req.admin = {
        userId: adminRow.user_id,
        email: adminRow.email,
        displayName: adminRow.display_name,
        role: adminRow.role,
      };
      return next();
    }
    return res.status(401).json({ error: 'admin_required' });
  } catch (err) {
    next(err);
  }
}
router.use(requireAdmin);

function requireSuper(req, res) {
  if (req.admin?.role === 'super_admin') return true;
  res.status(403).json({ error: 'super_admin_required' });
  return false;
}

router.post('/admins', ah(async (req, res) => {
  if (!requireSuper(req, res)) return;
  const email = String(req.body?.email || '').trim().toLowerCase();
  const displayName = String(req.body?.displayName || '').trim();
  const password = String(req.body?.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || displayName.length < 2 || password.length < 8) return res.status(400).json({ error: 'invalid_admin' });
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data?.user) return res.status(400).json({ error: 'admin_create_failed' });
  const { error: rowError } = await db.from('admins').insert({ user_id: data.user.id, email, display_name: displayName, role: 'admin', is_active: true, created_by: req.admin.userId });
  if (rowError) { await db.auth.admin.deleteUser(data.user.id); throw rowError; }
  await logAction(req, 'admin_added', 'admin', data.user.id, { email });
  res.json({ ok: true });
}));

router.delete('/admins/:id', ah(async (req, res) => {
  if (!requireSuper(req, res)) return;
  if (req.params.id === req.admin.userId) return res.status(400).json({ error: 'cannot_remove_self' });
  const { data: row, error } = await db.from('admins').select('role').eq('user_id', req.params.id).maybeSingle();
  if (error) throw error;
  if (!row) return res.status(404).json({ error: 'admin_not_found' });
  if (row.role === 'super_admin') return res.status(400).json({ error: 'cannot_remove_super_admin' });
  const { error: deleteError } = await db.auth.admin.deleteUser(req.params.id);
  if (deleteError) throw deleteError;
  await logAction(req, 'admin_removed', 'admin', req.params.id);
  res.json({ ok: true });
}));

router.get('/tools', ah(async (req, res) => {
  const [stages, state, logs, admins, invites, participants, tabLogs] = await Promise.all([
    db.from('stages').select('*').order('id'),
    db.from('competition_state').select('*').eq('id', 1).maybeSingle(),
    db.from('admin_actions').select('*').order('created_at', { ascending: false }).limit(100),
    db.from('admins').select('user_id,email,display_name,role,is_active,created_at').order('created_at'),
    db.from('admin_invites').select('*').order('created_at'),
    db.from('participants').select('id,roll_number,is_disqualified,disqualification_reason,qualified_stage_2,qualified_stage_3,stage1_score,stage2_score,stage3_score').eq('app_code', 'hawkins').limit(1000),
    db.from('tab_switch_logs').select('*,participants!inner(roll_number)').eq('participants.app_code', 'hawkins').order('created_at', { ascending: false }).limit(100),
  ]);
  for (const result of [stages, state, logs, admins, invites, participants, tabLogs]) if (result.error) throw result.error;
  res.json({ stages: stages.data || [], state: state.data || {}, logs: logs.data || [], tabLogs: tabLogs.data || [], admins: admins.data || [], invites: invites.data || [], participants: participants.data || [], questions: getAllQuestionsFlat() });
}));

router.patch('/stages/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  if (![1, 2, 3].includes(id)) return res.status(400).json({ error: 'invalid_stage' });
  const allowed = ['name', 'tagline', 'description', 'question_time_limit_seconds', 'total_time_limit_seconds'];
  const patch = Object.fromEntries(Object.entries(req.body || {}).filter(([key]) => allowed.includes(key)));
  if (!Object.keys(patch).length) return res.status(400).json({ error: 'empty_update' });
  patch.updated_at = new Date().toISOString();
  const { error } = await db.from('stages').update(patch).eq('id', id);
  if (error) throw error;
  await logAction(req, 'stage_updated', 'stage', String(id), patch);
  res.json({ ok: true });
}));

router.post('/stages/:id/:action', ah(async (req, res) => {
  const id = Number(req.params.id);
  const action = req.params.action;
  if (![1, 2, 3].includes(id) || !['start', 'pause', 'resume', 'end'].includes(action)) return res.status(400).json({ error: 'invalid_action' });
  const now = new Date().toISOString();
  let patch;
  if (action === 'start') patch = { status: 'active', started_at: now, paused_at: null, paused_duration_seconds: 0, ended_at: null };
  if (action === 'pause') patch = { status: 'paused', paused_at: now };
  if (action === 'resume') {
    const { data: current, error: readError } = await db.from('stages').select('paused_at,paused_duration_seconds').eq('id', id).maybeSingle();
    if (readError) throw readError;
    const pausedSeconds = current?.paused_at ? Math.max(0, Math.floor((Date.now() - new Date(current.paused_at).getTime()) / 1000)) : 0;
    patch = { status: 'active', paused_duration_seconds: Number(current?.paused_duration_seconds || 0) + pausedSeconds, paused_at: null };
  }
  if (action === 'end') patch = { status: 'ended', ended_at: now, paused_at: null };
  if (action === 'start') await db.from('stages').update({ status: 'ended', ended_at: now, paused_at: null }).neq('id', id).in('status', ['active', 'paused']);
  const { error } = await db.from('stages').update(patch).eq('id', id);
  if (error) throw error;
  if (action === 'start') await db.from('competition_state').update({ current_stage_id: id, updated_at: now }).eq('id', 1);
  await logAction(req, `stage_${action}`, 'stage', String(id));
  res.json({ ok: true });
}));

router.patch('/registration', ah(async (req, res) => {
  const { error } = await db.from('competition_state').update({ registration_open: !!req.body?.open, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) throw error;
  await logAction(req, 'registration_toggled', 'competition', '1', { open: !!req.body?.open });
  res.json({ ok: true });
}));

router.post('/questions', ah(async (req, res) => {
  const q = req.body || {};
  if (!q.id || ![1, 2, 3].includes(Number(q.level)) || !['mcq', 'shortcode', 'longcode'].includes(q.type) || !q.prompt) return res.status(400).json({ error: 'invalid_question' });
  const all = getAllQuestionsFlat();
  if (all.some(x => x.id === q.id)) return res.status(409).json({ error: 'question_exists' });
  await saveQuestions([...all, q]);
  await logAction(req, 'question_created', 'question', q.id);
  res.json({ ok: true });
}));

router.put('/questions/:id', ah(async (req, res) => {
  const all = getAllQuestionsFlat();
  const i = all.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'question_not_found' });
  const q = { ...all[i], ...req.body, id: all[i].id };
  if (![1, 2, 3].includes(Number(q.level)) || !q.prompt) return res.status(400).json({ error: 'invalid_question' });
  all[i] = q;
  await saveQuestions(all);
  await logAction(req, 'question_updated', 'question', q.id);
  res.json({ ok: true });
}));

router.delete('/questions/:id', ah(async (req, res) => {
  const all = getAllQuestionsFlat();
  if (!all.some(x => x.id === req.params.id)) return res.status(404).json({ error: 'question_not_found' });
  await saveQuestions(all.filter(x => x.id !== req.params.id));
  await logAction(req, 'question_deleted', 'question', req.params.id);
  res.json({ ok: true });
}));

router.post('/participants/:id/disqualification', ah(async (req, res) => {
  const disqualified = !!req.body?.disqualified;
  const reason = disqualified ? String(req.body?.reason || '').trim().slice(0, 500) : null;
  if (disqualified && !reason) return res.status(400).json({ error: 'reason_required' });
  const { error } = await db.from('participants').update({ is_disqualified: disqualified, disqualification_reason: reason }).eq('id', req.params.id).eq('app_code', 'hawkins');
  if (error) throw error;
  await logAction(req, disqualified ? 'participant_disqualified' : 'participant_reinstated', 'participant', req.params.id, { reason });
  res.json({ ok: true });
}));

router.post('/qualification/top', ah(async (req, res) => {
  const stage = Number(req.body?.stage);
  const count = Math.max(1, Math.min(1000, Number(req.body?.count) || 0));
  if (![2, 3].includes(stage) || !count) return res.status(400).json({ error: 'invalid_request' });
  const { data, error } = await db.from('participants').select('id').eq('app_code', 'hawkins').eq('is_demo', false).eq('is_disqualified', false).order(stage === 2 ? 'stage1_score' : 'stage2_score', { ascending: false }).limit(count);
  if (error) throw error;
  const column = stage === 2 ? 'qualified_stage_2' : 'qualified_stage_3';
  await db.from('participants').update({ [column]: false }).eq('app_code', 'hawkins');
  if (data?.length) await db.from('participants').update({ [column]: true }).in('id', data.map(p => p.id));
  await logAction(req, 'participants_qualified', 'stage', String(stage), { count: data?.length || 0 });
  res.json({ ok: true, count: data?.length || 0 });
}));

router.post('/qualification/:id', ah(async (req, res) => {
  const stage = Number(req.body?.stage);
  if (![2, 3].includes(stage)) return res.status(400).json({ error: 'invalid_stage' });
  const column = stage === 2 ? 'qualified_stage_2' : 'qualified_stage_3';
  const { error } = await db.from('participants').update({ [column]: !!req.body?.qualified }).eq('id', req.params.id).eq('app_code', 'hawkins');
  if (error) throw error;
  await logAction(req, 'participant_qualification_changed', 'participant', req.params.id, { stage, qualified: !!req.body?.qualified });
  res.json({ ok: true });
}));

router.post('/recalculate-stage1', ah(async (req, res) => {
  const { data: rows, error } = await db.from('submissions').select('participant_id,marks_awarded,is_correct').eq('stage_id', 1).limit(5000);
  if (error) throw error;
  const scores = new Map();
  for (const row of rows || []) scores.set(row.participant_id, (scores.get(row.participant_id) || 0) + Number(row.marks_awarded ?? (row.is_correct ? 10 : 0)));
  for (const [id, score] of scores) {
    const { error: updateError } = await db.from('participants').update({ stage1_score: score }).eq('id', id).eq('app_code', 'hawkins');
    if (updateError) throw updateError;
  }
  await logAction(req, 'stage1_scores_recalculated', 'stage', '1', { participants: scores.size });
  res.json({ ok: true, participants: scores.size });
}));

async function logAction(req, action, targetType = null, targetId = null, metadata = {}) {
  try {
    await db.from('admin_actions').insert({
      admin_user_id: req.admin?.userId ?? null,
      admin_email: req.admin?.email ?? null,
      action,
      target_type: targetType,
      target_id: targetId,
      metadata,
    });
  } catch (err) {
    console.error('[hawkins] audit log failed:', err.message);
  }
}

// POST /api/admin/start — releases the lobby: everyone in lobby moves to ready
router.post('/start', ah(async (req, res) => {
  const ev = await setEventStarted(true);
  await logAction(req, 'event_started', 'event', null, { startedAt: ev.startedAt });
  res.json({ ok: true, startedAt: ev.startedAt });
}));

// POST /api/admin/reset — wipe participants + results + lobby state
router.post('/reset', ah(async (req, res) => {
  await resetStore();
  await resetEventControl();
  await clearResults();
  await logAction(req, 'event_reset', 'event');
  res.json({ ok: true });
}));

// POST /api/admin/emergency-unlock — release a stuck participant's device
// lock so they can re-login (new PC, crashed browser, forgotten PIN).
// Body: { participantId? | username?, clearPin?, reason? }
router.post('/emergency-unlock', ah(async (req, res) => {
  const { participantId, username, clearPin = false, reason } = req.body || {};

  let id = participantId || null;
  let roll = null;
  if (!id && username) {
    const rec = await getParticipantByUsername(username);
    if (!rec) return res.status(404).json({ error: 'unknown_participant' });
    id = rec.participantId;
    roll = rec.username;
  }
  if (!id) return res.status(400).json({ error: 'missing_target' });

  await releaseSession(id, { clearPin: !!clearPin });
  await logAction(req, 'emergency_unlock', 'participant', id, {
    username: roll,
    clearPin: !!clearPin,
    reason: reason || null,
  });
  res.json({ ok: true, participantId: id, clearedPin: !!clearPin });
}));

// POST /api/admin/wipe-demo — remove free-demo participants only
router.post('/wipe-demo', ah(async (req, res) => {
  const wiped = await wipeDemo();
  await logAction(req, 'demo_wiped', 'participant', null, { wiped });
  res.json({ ok: true, wiped });
}));

// GET /api/admin/overview — REAL event participants only (demo is separate)
router.get('/overview', ah(async (req, res) => {
  const ev = getEventControl();
  const started = !!ev.started;

  const all = await listAllParticipants();
  const demoCount = all.filter(p => p.isDemo).length;

  const participants = all.filter(p => !p.isDemo).map(p => {
    const correct = p.answers.filter(a => a.correct).length;
    const timeouts = p.answers.filter(a => a.timeout).length;
    const pendingReview = p.answers.filter(a => a.pendingReview).length;
    const score = p.answers.reduce((s, a) => s + (a.earned || 0), 0);
    const displayScreen = (!started && p.screen === 'ready') ? 'lobby' : p.screen;

    return {
      participantId: p.participantId,
      username: p.username,
      collegeCode: p.collegeCode,
      isDemo: !!p.isDemo,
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
    demoCount,
    pendingReviewTotal: participants.reduce((s, p) => s + p.pendingReview, 0),
    eventStarted: started,
    eventStartedAt: ev.startedAt,
    lobbyCount: participants.filter(p => p.screen === 'lobby').length,
    participants,
    serverTime: Date.now(),
  });
}));

router.get('/review', ah(async (req, res) => {
  const reveal = req.query.reveal === '1';
  res.json(await getPendingReviewQueue({ reveal }));
}));

router.post('/score', ah(async (req, res) => {
  const { participantId, questionId, earned, note } = req.body || {};
  const result = await scoreAnswer({
    participantId,
    questionId,
    earned,
    note,
    reviewedBy: req.admin?.userId ?? null,
  });

  if (result.error === 'participant_not_found' || result.error === 'answer_not_found') {
    return res.status(404).json(result);
  }
  if (result.error === 'invalid_earned' || result.error === 'out_of_range') {
    return res.status(400).json(result);
  }

  await logAction(req, 'score_submission', 'submission', `${participantId}:${questionId}`, {
    earned,
    note: note || null,
  });
  res.json(result);
}));

// POST /api/admin/ai-grade — grade code answers with Gemini.
//   body: { participantId, questionId }  -> grade one pending answer
//   body: { all: true }                  -> grade every pending answer (paced)
// Writes marks + reviewer_comment + the 007 AI columns (ai_efficiency,
// ai_remaining_errors, ai_confidence) used by the efficiency ranking.
router.post('/ai-grade', ah(async (req, res) => {
  if (!isAiGradingConfigured()) {
    return res.status(500).json({ error: 'ai_not_configured' });
  }

  const { participantId, questionId, all } = req.body || {};
  const adminUserId = req.admin?.userId ?? null;
  const adminEmail = req.admin?.email ?? null;

  if (all) {
    const out = await gradeAllPending({ adminUserId, adminEmail });
    await logAction(req, 'ai_grade_batch', 'event', null, { graded: out.graded, failed: out.failed });
    return res.json(out);
  }

  if (!participantId || !questionId) {
    return res.status(400).json({ error: 'missing_target' });
  }

  const { items } = await getPendingReviewQueue({ reveal: true });
  const item = items.find(i => i.participantId === participantId && i.questionId === questionId);
  if (!item) return res.status(404).json({ error: 'answer_not_pending' });

  try {
    const r = await gradeAnswer({ item, adminUserId, adminEmail });
    await logAction(req, 'ai_grade_submission', 'submission', `${participantId}:${questionId}`, {
      earned: r.earned,
      efficiency: r.efficiency,
      remainingErrors: r.remainingErrors,
    });
    res.json({ ok: true, ...r });
  } catch (err) {
    console.error('[hawkins] AI grade failed:', err.message);
    res.status(502).json({ error: 'ai_grade_failed', message: String(err.message || '').slice(0, 300) });
  }
}));

router.post('/publish', ah(async (req, res) => {
  const force = !!req.body?.force;
  const pending = await countPendingReviews();

  if (pending > 0 && !force) {
    return res.status(409).json({ error: 'pending_reviews', pendingCount: pending });
  }

  const standings = await computeStandings();
  // Demo rows never ship in the published payload — the public leaderboard
  // must contain real participants only.
  const { demoRows, ...rest } = standings;
  const results = {
    published: true,
    publishedAt: Date.now(),
    ...rest,
    demoCount: demoRows.length,
  };
  await saveResults(results);
  await logAction(req, 'leaderboard_published', 'event', null, { pending, force });
  res.json(results);
}));

router.get('/leaderboard', ah(async (req, res) => {
  if (req.query.preview === '1') {
    const stored = getResults();
    return res.json({
      published: !!stored?.published,
      preview: true,
      ...(await computeStandings()),
    });
  }
  const stored = getResults();
  if (!stored?.published) return res.json({ published: false });
  res.json(stored);
}));

router.get('/export', ah(async (req, res) => {
  const format = (req.query.format || 'csv').toLowerCase();

  if (format !== 'csv') return res.status(400).json({ error: 'unsupported_export_format' });

  if (format === 'csv') {
    const stored = getResults();
    const standings = stored?.published ? stored : await computeStandings();
    const headers = [
      'rank', 'username', 'collegeCode', 'score', 'totalPossible',
      'correct', 'pendingReview', 'timeouts', 'status', 'efficiency',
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

}));

export default router;
