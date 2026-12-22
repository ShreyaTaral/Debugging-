// Single place that knows how to talk to the server + where the token lives.

const TOKEN_KEY = 'hawkins_token';

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(token) {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* storage blocked */ }
}
export function clearToken() {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const t = getToken();
    if (t) headers.Authorization = `Bearer ${t}`;
  }

  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error('network_error');
    err.error = 'network_error';
    throw err;
  }

  if (res.status === 401) {
    clearToken();
    const err = new Error('unauthorized');
    err.code = 401;
    err.error = 'unauthorized';
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `http_${res.status}`);
    err.code = res.status;
    err.error = data.error || 'unknown';
    throw err;
  }
  return data;
}

export const apiJoin = (username, collegeCode) =>
  request('/api/join', { method: 'POST', body: { username, collegeCode }, auth: false });

export const apiState = () => request('/api/state');

export const apiBegin = () => request('/api/begin', { method: 'POST' });

export const apiSubmit = (questionId, value) =>
  request('/api/submit', { method: 'POST', body: { questionId, value } });