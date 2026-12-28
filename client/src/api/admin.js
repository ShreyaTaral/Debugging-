// Admin API client — Supabase Auth session (email/password) managed by the
// gateway. Tokens live in sessionStorage; access tokens auto-refresh.
const SESSION_KEY = 'hawkins_admin_session';

export class AdminAuthError extends Error {}

export function getAdminSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAdminSession(session, admin) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, admin }));
  } catch {
    /* ignore */
  }
}

export function clearAdminSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function getAdminInfo() {
  return getAdminSession()?.admin || null;
}

export function isAdminAuthenticated() {
  return !!getAdminSession();
}

// ---------------------------------------------------------------------------
// Auth endpoints
// ---------------------------------------------------------------------------
export async function bootstrapStatus() {
  let res;
  try {
    res = await fetch('/api/admin/bootstrap-status');
  } catch {
    throw new Error('network_error');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'bootstrap_status_failed');
  return data; // { needed: boolean }
}

export async function adminBootstrap({ email, password, displayName }) {
  let res;
  try {
    res = await fetch('/api/admin/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, displayName }),
    });
  } catch {
    throw new Error('network_error');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `http_${res.status}`);
    err.error = data.error;
    throw err;
  }
  if (data.session) setAdminSession(data.session, data.admin);
  return data;
}

export async function adminLogin(email, password) {
  let res;
  try {
    res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new Error('network_error');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `http_${res.status}`);
    err.error = data.error;
    err.code = res.status;
    throw err;
  }
  setAdminSession(data.session, data.admin);
  return data;
}

export async function adminLogout() {
  const session = getAdminSession();
  clearAdminSession();
  if (!session?.access_token) return;
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
  } catch {
    /* best effort */
  }
}

// ---------------------------------------------------------------------------
// Token refresh — called before requests when the access token is expiring
// ---------------------------------------------------------------------------
async function refreshSession() {
  const session = getAdminSession();
  if (!session?.refresh_token) throw new AdminAuthError('unauthorized');

  let res;
  try {
    res = await fetch('/api/admin/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
  } catch {
    throw new AdminAuthError('unauthorized');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    clearAdminSession();
    throw new AdminAuthError('unauthorized');
  }
  setAdminSession(data.session, data.admin);
  return data.session;
}

async function ensureFreshToken() {
  const session = getAdminSession();
  if (!session) throw new AdminAuthError('unauthorized');
  const expiresAt = session.expires_at || 0; // seconds since epoch
  if (Date.now() / 1000 > expiresAt - 60) {
    await refreshSession();
  }
  return getAdminSession();
}

// ---------------------------------------------------------------------------
// Authenticated JSON fetch (same contract as before: AdminAuthError on 401)
// ---------------------------------------------------------------------------
async function adminFetch(path, { method = 'GET', body, retry = true } = {}) {
  const session = await ensureFreshToken();
  const headers = { Authorization: `Bearer ${session.access_token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('network_error');
  }

  if (res.status === 401 && retry) {
    // Access token may have been revoked — one refresh retry, then give up.
    try {
      await refreshSession();
      return adminFetch(path, { method, body, retry: false });
    } catch {
      clearAdminSession();
      throw new AdminAuthError('unauthorized');
    }
  }
  if (res.status === 401) {
    clearAdminSession();
    throw new AdminAuthError('unauthorized');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `http_${res.status}`);
    err.error = data.error;
    err.code = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const adminOverview = () => adminFetch('/api/admin/overview');
export const adminReview = (reveal) =>
  adminFetch(`/api/admin/review${reveal ? '?reveal=1' : ''}`);
export const adminScore = (payload) =>
  adminFetch('/api/admin/score', { method: 'POST', body: payload });
// AI grading: { participantId, questionId } for one, { all: true } for batch
export const adminAiGrade = (payload) =>
  adminFetch('/api/admin/ai-grade', { method: 'POST', body: payload });
export const adminWipeDemo = () =>
  adminFetch('/api/admin/wipe-demo', { method: 'POST' });
// Release a stuck participant's device lock (crashed PC / forgotten PIN)
export const adminEmergencyUnlock = (payload) =>
  adminFetch('/api/admin/emergency-unlock', { method: 'POST', body: payload });
export const adminPublish = (force) =>
  adminFetch('/api/admin/publish', { method: 'POST', body: { force: !!force } });
export const adminLeaderboard = () => adminFetch('/api/admin/leaderboard');
export const adminPreview = () => adminFetch('/api/admin/leaderboard?preview=1');
export const adminReset = () => adminFetch('/api/admin/reset', { method: 'POST' });
export const adminStart = () => adminFetch('/api/admin/start', { method: 'POST' });
export const adminTools = () => adminFetch('/api/admin/tools');
export const adminStageUpdate = (id, body) => adminFetch(`/api/admin/stages/${id}`, { method: 'PATCH', body });
export const adminStageAction = (id, action) => adminFetch(`/api/admin/stages/${id}/${action}`, { method: 'POST' });
export const adminRegistration = (open) => adminFetch('/api/admin/registration', { method: 'PATCH', body: { open } });
export const adminQuestionSave = (question, existingId) => adminFetch(existingId ? `/api/admin/questions/${existingId}` : '/api/admin/questions', { method: existingId ? 'PUT' : 'POST', body: question });
export const adminQuestionDelete = (id) => adminFetch(`/api/admin/questions/${id}`, { method: 'DELETE' });
export const adminDisqualify = (id, disqualified, reason) => adminFetch(`/api/admin/participants/${id}/disqualification`, { method: 'POST', body: { disqualified, reason } });
export const adminQualifyTop = (stage, count) => adminFetch('/api/admin/qualification/top', { method: 'POST', body: { stage, count } });
export const adminQualification = (id, stage, qualified) => adminFetch(`/api/admin/qualification/${id}`, { method: 'POST', body: { stage, qualified } });
export const adminRecalculateStage1 = () => adminFetch('/api/admin/recalculate-stage1', { method: 'POST' });
export const adminAddAdmin = (body) => adminFetch('/api/admin/admins', { method: 'POST', body });
export const adminRemoveAdmin = (id) => adminFetch(`/api/admin/admins/${id}`, { method: 'DELETE' });

export async function adminDownloadExport() {
  const session = await ensureFreshToken();
  let res;
  try {
    res = await fetch('/api/admin/export?format=csv', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
  } catch {
    throw new Error('network_error');
  }
  if (res.status === 401) {
    clearAdminSession();
    throw new AdminAuthError('unauthorized');
  }
  if (!res.ok) throw new Error('export_failed');

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'hawkins-leaderboard.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
