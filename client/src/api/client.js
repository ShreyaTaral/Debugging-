// Single place that knows how to talk to the server + where the token lives.
//
// The free demo (/demo) and the real event use SEPARATE token slots, so a
// demo session can never resume a real participant (and vice versa).

const TOKEN_KEY = 'hawkins_token';
const DEMO_TOKEN_KEY = 'hawkins_demo_token';

let demoMode = false;

/** Switch the token slot used by every subsequent call (set once at boot). */
export function setDemoMode(on) {
  demoMode = !!on;
}

export function isDemoMode() {
  return demoMode;
}

const tokenKey = () => (demoMode ? DEMO_TOKEN_KEY : TOKEN_KEY);

export function getToken() {
  try { return localStorage.getItem(tokenKey()); } catch { return null; }
}
export function setToken(token) {
  try { localStorage.setItem(tokenKey(), token); } catch { /* storage blocked */ }
}
export function clearToken() {
  try { localStorage.removeItem(tokenKey()); } catch { /* storage blocked */ }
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

export const apiJoin = (username, collegeCode, pin) =>
  request('/api/join', { method: 'POST', body: { username, collegeCode, pin }, auth: false });

// Free demo entry — server marks the participant is_demo + DEMO- roll.
export const apiDemoJoin = (username, collegeCode) =>
  request('/api/demo/join', { method: 'POST', body: { username, collegeCode }, auth: false });

// Crash / waiting-time recovery: log back in by name + college code (plus the
// Recovery PIN if one was set). previousToken tells the server "same device".
export const apiRejoin = (username, collegeCode, { pin, previousToken } = {}) =>
  request('/api/rejoin', {
    method: 'POST',
    body: { username, collegeCode, pin, previousToken },
    auth: false,
  });

export const apiState = () => request('/api/state');

export const apiBegin = () => request('/api/begin', { method: 'POST' });

export const apiSubmit = (questionId, value) =>
  request('/api/submit', { method: 'POST', body: { questionId, value } });

export const apiLogTabSwitch = (eventType) =>
  request('/api/tab-switch', { method: 'POST', body: { eventType } });

export const apiSaveStoryPhase = (phase) =>
  request('/api/story-phase', { method: 'POST', body: { phase } });
