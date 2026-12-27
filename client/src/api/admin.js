const KEY_STORAGE = 'hawkins_admin_key';

export class AdminAuthError extends Error {}

export function getAdminKey() {
  try { return sessionStorage.getItem(KEY_STORAGE); } catch { return null; }
}
export function setAdminKey(k) {
  try { sessionStorage.setItem(KEY_STORAGE, k); } catch { /* ignore */ }
}
export function clearAdminKey() {
  try { sessionStorage.removeItem(KEY_STORAGE); } catch { /* ignore */ }
}

async function adminFetch(path, { method = 'GET', body } = {}) {
  const key = getAdminKey();
  const headers = { 'x-admin-key': key || '' };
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

  if (res.status === 401) {
    clearAdminKey();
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
export const adminPublish = (force) =>
  adminFetch('/api/admin/publish', { method: 'POST', body: { force: !!force } });
export const adminLeaderboard = () => adminFetch('/api/admin/leaderboard');
export const adminPreview = () => adminFetch('/api/admin/leaderboard?preview=1');
export const adminReset = () => adminFetch('/api/admin/reset', { method: 'POST' });
export const adminStart = () => adminFetch('/api/admin/start', { method: 'POST' });

export async function adminDownloadExport(format) {
  const key = getAdminKey();
  const res = await fetch(`/api/admin/export?format=${format}`, {
    headers: { 'x-admin-key': key || '' },
  });
  if (res.status === 401) {
    clearAdminKey();
    throw new AdminAuthError('unauthorized');
  }
  if (!res.ok) throw new Error('export_failed');

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = format === 'csv' ? 'hawkins-leaderboard.csv' : 'hawkins-full-export.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}