// ============================================================================
// Admin authentication routes — Supabase Auth email/password + admins table.
//   GET  /api/admin/bootstrap-status  -> { needed } (is first super admin set up?)
//   POST /api/admin/bootstrap         -> create the FIRST super admin (only while
//                                        the admins table is empty)
//   POST /api/admin/login             -> { email, password } -> session + admin
//   POST /api/admin/refresh           -> { refresh_token } -> fresh session
//   GET  /api/admin/me                -> current admin (Bearer required)
//   POST /api/admin/logout            -> best-effort server-side sign-out
// ============================================================================
import { Router } from 'express';
import { createClient } from '@supabase/supabase-js';
import { db, supabaseUrl, anonKey } from '../db.js';

const router = Router();

function ah(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Anonymous client for GoTrue endpoints (password grant / refresh).
function authClient() {
  return createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Client scoped to a user's JWT so SECURITY DEFINER RPCs see auth.uid().
function userClient(accessToken) {
  return createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadAdminRow(userId) {
  const { data, error } = await db
    .from('admins')
    .select('user_id, email, display_name, role, is_active')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function adminsCount() {
  const { count, error } = await db.from('admins').select('*', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

/** Validate an access token -> admin row (or null). */
async function verifyAdminToken(accessToken) {
  const { data, error } = await db.auth.getUser(accessToken);
  if (error || !data?.user) return null;
  const row = await loadAdminRow(data.user.id);
  if (!row || !row.is_active) return null;
  return row;
}

function sessionPayload(session) {
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at,
    token_type: session.token_type,
  };
}

function adminPayload(row) {
  return {
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    userId: row.user_id,
  };
}

async function audit(action, adminRow, metadata = {}) {
  try {
    await db.from('admin_actions').insert({
      admin_user_id: adminRow?.user_id ?? null,
      admin_email: adminRow?.email ?? null,
      action,
      target_type: 'auth',
      metadata,
    });
  } catch (err) {
    console.error('[hawkins] auth audit failed:', err.message);
  }
}

// GET /api/admin/bootstrap-status — public: tells the lock screen which form to show
router.get('/bootstrap-status', ah(async (req, res) => {
  const count = await adminsCount();
  res.json({ needed: count === 0 });
}));

// POST /api/admin/bootstrap — create the first super admin while table is empty
router.post('/bootstrap', ah(async (req, res) => {
  const { email, password, displayName } = req.body || {};
  const mail = String(email || '').trim().toLowerCase();
  const name = String(displayName || '').trim();
  const pass = String(password || '');

  // Already bootstrapped? Short-circuit before validating the payload.
  if ((await adminsCount()) > 0) {
    return res.status(403).json({ error: 'bootstrap_done' });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
    return res.status(400).json({ error: 'invalid_email' });
  }
  if (pass.length < 8) {
    return res.status(400).json({ error: 'password_too_short' });
  }
  if (name.length < 2) {
    return res.status(400).json({ error: 'invalid_name' });
  }

  const { data: created, error: createErr } = await db.auth.admin.createUser({
    email: mail,
    password: pass,
    email_confirm: true,
  });
  if (createErr || !created?.user) {
    console.error('[hawkins] bootstrap createUser failed:', createErr?.message);
    return res.status(400).json({ error: 'create_failed' });
  }

  const { error: insertErr } = await db.from('admins').insert({
    user_id: created.user.id,
    email: mail,
    display_name: name,
    role: 'super_admin',
    is_active: true,
  });
  if (insertErr) {
    console.error('[hawkins] bootstrap admins insert failed:', insertErr.message);
    return res.status(500).json({ error: 'bootstrap_failed' });
  }

  // Sign the new super admin in immediately
  const { data: signIn, error: signErr } = await authClient().auth.signInWithPassword({
    email: mail,
    password: pass,
  });
  if (signErr || !signIn?.session) {
    console.error('[hawkins] bootstrap sign-in failed:', signErr?.message);
    return res.json({ ok: true, needsLogin: true });
  }

  const row = await loadAdminRow(created.user.id);
  await audit('super_admin_bootstrapped', row, { email: mail });
  res.json({
    ok: true,
    session: sessionPayload(signIn.session),
    admin: adminPayload(row),
  });
}));

// POST /api/admin/login
router.post('/login', ah(async (req, res) => {
  const { email, password } = req.body || {};
  const mail = String(email || '').trim().toLowerCase();
  const pass = String(password || '');
  if (!mail || !pass) return res.status(400).json({ error: 'missing_credentials' });

  const { data, error } = await authClient().auth.signInWithPassword({ email: mail, password: pass });
  if (error || !data?.session) {
    return res.status(401).json({ error: 'invalid_credentials' });
  }

  // Auto-claim a pending invite (admin_invites -> admins) using the user's JWT.
  try {
    await userClient(data.session.access_token).rpc('admin_claim_invite');
  } catch {
    // best-effort — absence of an invite is not an error
  }

  const row = await loadAdminRow(data.user.id);
  if (!row || !row.is_active) {
    return res.status(403).json({ error: 'not_admin' });
  }

  await audit('admin_login', row, { email: mail });
  res.json({ session: sessionPayload(data.session), admin: adminPayload(row) });
}));

// POST /api/admin/refresh
router.post('/refresh', ah(async (req, res) => {
  const { refresh_token } = req.body || {};
  if (!refresh_token) return res.status(400).json({ error: 'missing_refresh_token' });

  const { data, error } = await authClient().auth.refreshSession({ refresh_token });
  if (error || !data?.session) {
    return res.status(401).json({ error: 'refresh_failed' });
  }

  const row = await verifyAdminToken(data.session.access_token);
  if (!row) return res.status(403).json({ error: 'not_admin' });

  res.json({ session: sessionPayload(data.session), admin: adminPayload(row) });
}));

// GET /api/admin/me
router.get('/me', ah(async (req, res) => {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'unauthorized' });
  const row = await verifyAdminToken(auth.slice(7).trim());
  if (!row) return res.status(401).json({ error: 'unauthorized' });
  res.json({ admin: adminPayload(row) });
}));

// POST /api/admin/logout — best effort (client clears session regardless)
router.post('/logout', ah(async (req, res) => {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    try {
      await userClient(auth.slice(7).trim()).auth.signOut();
    } catch {
      // ignore — client discards the session anyway
    }
  }
  res.json({ ok: true });
}));

export default router;
