import { useCallback, useEffect, useState } from 'react';
import {
  AdminAuthError,
  adminDownloadExport,
  adminOverview,
  adminReset,
  adminStart,
  clearAdminKey,
  getAdminKey,
  setAdminKey,
} from '../api/admin';
import { MonitorTable } from '../components/admin/MonitorTable';
import { ReviewQueue } from '../components/admin/ReviewQueue';
import { ResultsPanel } from '../components/admin/ResultsPanel';

export function AdminConsole() {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [gateError, setGateError] = useState('');

  const [tab, setTab] = useState('monitor');
  const [overview, setOverview] = useState(null);
  const [connError, setConnError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [resetBusy, setResetBusy] = useState(false);
  const [startBusy, setStartBusy] = useState(false);

  const handleUnauthorized = useCallback(() => {
    clearAdminKey();
    setAuthed(false);
    setOverview(null);
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const data = await adminOverview();
      setOverview(data);
      setConnError(false);
    } catch (err) {
      if (err instanceof AdminAuthError) handleUnauthorized();
      else setConnError(true);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getAdminKey()) { if (!cancelled) setChecking(false); return; }
      try {
        const data = await adminOverview();
        if (!cancelled) { setOverview(data); setAuthed(true); }
      } catch {
        if (!cancelled) clearAdminKey();
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!authed) return;
    loadOverview();
    const id = setInterval(loadOverview, 4000);
    return () => clearInterval(id);
  }, [authed, loadOverview]);

  const submitGate = async (e) => {
    e.preventDefault();
    const key = keyInput.trim();
    if (!key) return;
    setAdminKey(key);
    try {
      const data = await adminOverview();
      setOverview(data);
      setAuthed(true);
      setGateError('');
      setKeyInput('');
    } catch {
      clearAdminKey();
      setGateError('Invalid key — access denied.');
    }
  };

  const doReset = async () => {
    if (!window.confirm('Reset the entire event? This wipes participants, answers, scores, published results and lobby state.')) return;
    setResetBusy(true);
    try {
      await adminReset();
      setRefreshKey(k => k + 1);
      await loadOverview();
    } catch (err) {
      if (err instanceof AdminAuthError) handleUnauthorized();
    } finally {
      setResetBusy(false);
    }
  };

  const doStart = async () => {
    if (!window.confirm('Start the test for everyone in the lobby? Participants will begin their intro now.')) return;
    setStartBusy(true);
    try {
      await adminStart();
      await loadOverview();
    } catch (err) {
      if (err instanceof AdminAuthError) handleUnauthorized();
    } finally {
      setStartBusy(false);
    }
  };

  const exportFile = async (format) => {
    try {
      await adminDownloadExport(format);
    } catch (err) {
      if (err instanceof AdminAuthError) handleUnauthorized();
    }
  };

  if (checking) {
    return (
      <div className="lab-screen">
        <section className="lab-card">
          <div className="lab-subtitle">Verifying console access…</div>
        </section>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="lab-screen">
        <section className="lab-card">
          <header className="lab-head">
            <div>
              <h1 className="lab-title">Admin Console</h1>
              <div className="lab-subtitle">Hawkins National Laboratory · Restricted</div>
            </div>
            <span className="signal-tag">Locked</span>
          </header>

          <form onSubmit={submitGate}>
            <label className="code-field-label" htmlFor="admin-key">Access key</label>
            <input
              id="admin-key"
              className="code-input"
              type="password"
              value={keyInput}
              onChange={e => setKeyInput(e.target.value)}
              placeholder="Enter admin key…"
              autoComplete="off"
              autoFocus
            />
            <div className="actions">
              <button className="btn" type="submit">Unlock Console</button>
            </div>
            {gateError && <p className="form-error">{gateError}</p>}
          </form>
        </section>
      </div>
    );
  }

  const pendingTotal = overview?.pendingReviewTotal ?? 0;
  const lobbyCount = overview?.lobbyCount ?? 0;
  const started = !!overview?.eventStarted;

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-brand">
          <span className="lab-dot" />
          Hawkins Lab · Admin Console
        </div>

        <div className="admin-stats">
          <span>{overview?.total ?? '—'} subjects</span>
          <span className={pendingTotal > 0 ? 'stat warn' : 'stat'}>
            {pendingTotal} pending reviews
          </span>
          {started ? (
            <span className="stat ok">test started</span>
          ) : (
            <span className="stat warn">{lobbyCount} in lobby</span>
          )}
          {connError && <span className="stat crit">connection issue</span>}
        </div>

        <div className="admin-actions">
          <button
            className="admin-btn primary"
            onClick={doStart}
            disabled={startBusy || started}
          >
            {started ? 'Test Started' : startBusy ? 'Starting…' : 'Start Test'}
          </button>
          <button className="admin-btn" onClick={() => exportFile('csv')}>Export CSV</button>
          <button className="admin-btn" onClick={() => exportFile('json')}>Export JSON</button>
          <button className="admin-btn danger" onClick={doReset} disabled={resetBusy}>
            {resetBusy ? 'Resetting…' : 'Reset'}
          </button>
        </div>
      </header>

      <nav className="admin-tabs">
        <button
          className={`admin-tab ${tab === 'monitor' ? 'active' : ''}`}
          onClick={() => setTab('monitor')}
        >Live Monitor</button>
        <button
          className={`admin-tab ${tab === 'review' ? 'active' : ''}`}
          onClick={() => setTab('review')}
        >Review Queue{pendingTotal > 0 ? ` (${pendingTotal})` : ''}</button>
        <button
          className={`admin-tab ${tab === 'results' ? 'active' : ''}`}
          onClick={() => setTab('results')}
        >Leaderboard</button>
      </nav>

      <main className="admin-content">
        {tab === 'monitor' && <MonitorTable overview={overview} />}
        {tab === 'review' && (
          <ReviewQueue
            key={`rv-${refreshKey}`}
            onUnauthorized={handleUnauthorized}
            onChanged={loadOverview}
            refreshKey={refreshKey}
          />
        )}
        {tab === 'results' && (
          <ResultsPanel
            key={`res-${refreshKey}`}
            pendingCount={pendingTotal}
            onUnauthorized={handleUnauthorized}
            refreshKey={refreshKey}
          />
        )}
      </main>
    </div>
  );
}