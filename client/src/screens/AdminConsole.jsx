import { useCallback, useEffect, useState } from 'react';
import {
  AdminAuthError,
  adminBootstrap,
  adminDownloadExport,
  adminEmergencyUnlock,
  adminLogin,
  adminLogout,
  adminOverview,
  adminReset,
  adminStart,
  adminWipeDemo,
  bootstrapStatus,
  clearAdminSession,
  getAdminInfo,
  isAdminAuthenticated,
} from '../api/admin';
import { MonitorTable } from '../components/admin/MonitorTable';
import { ReviewQueue } from '../components/admin/ReviewQueue';
import { ResultsPanel } from '../components/admin/ResultsPanel';
import { AdminTools } from '../components/admin/AdminTools';

export function AdminConsole() {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [mode, setMode] = useState('login'); // 'login' | 'bootstrap'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [gateError, setGateError] = useState('');
  const [gateBusy, setGateBusy] = useState(false);
  const [adminInfo, setAdminInfo] = useState(() => getAdminInfo());

  const [tab, setTab] = useState('monitor');
  const [overview, setOverview] = useState(null);
  const [connError, setConnError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [resetBusy, setResetBusy] = useState(false);
  const [startBusy, setStartBusy] = useState(false);
  const [wipeBusy, setWipeBusy] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(null);

  const handleUnauthorized = useCallback(() => {
    clearAdminSession();
    setAdminInfo(null);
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
      if (isAdminAuthenticated()) {
        try {
          const data = await adminOverview();
          if (!cancelled) { setOverview(data); setAuthed(true); setAdminInfo(getAdminInfo()); }
        } catch {
          if (!cancelled) clearAdminSession();
        } finally {
          if (!cancelled) setChecking(false);
        }
        return;
      }
      // Not signed in — ask the server whether the first super admin exists yet
      try {
        const { needed } = await bootstrapStatus();
        if (!cancelled) setMode(needed ? 'bootstrap' : 'login');
      } catch {
        if (!cancelled) setMode('login');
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
    if (gateBusy) return;
    setGateBusy(true);
    setGateError('');
    try {
      if (mode === 'bootstrap') {
        await adminBootstrap({ email, password, displayName });
      } else {
        await adminLogin(email, password);
      }
      const data = await adminOverview();
      setOverview(data);
      setAdminInfo(getAdminInfo());
      setAuthed(true);
      setEmail(''); setPassword(''); setDisplayName('');
    } catch (err) {
      clearAdminSession();
      const map = {
        invalid_credentials: 'Invalid email or password.',
        not_admin: 'This account is not authorized as an admin. Ask a super admin to grant access.',
        password_too_short: 'Password must be at least 8 characters.',
        invalid_email: 'Enter a valid email address.',
        invalid_name: 'Display name must be at least 2 characters.',
        bootstrap_done: 'A super admin already exists — sign in instead.',
        create_failed: 'Could not create the account (it may already exist).',
        network_error: 'Cannot reach the server.',
      };
      setGateError(map[err?.error] || map[err?.message] || 'Access denied — try again.');
    } finally {
      setGateBusy(false);
    }
  };

  const signOut = async () => {
    await adminLogout();
    setAdminInfo(null);
    setAuthed(false);
    setOverview(null);
    setMode('login');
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

  // Emergency Unlock — releases a stuck participant's device lock (crashed PC,
  // closed browser, forgotten Recovery PIN) so they can rejoin immediately.
  const doUnlock = async (p) => {
    if (unlockBusy) return;
    const ok = window.confirm(
      `Emergency Unlock for ${p.username}?\n\nTheir current session is released and they can log back in right away with their name + college code. All saved answers are kept.`
    );
    if (!ok) return;
    setUnlockBusy(p.participantId);
    try {
      await adminEmergencyUnlock({ participantId: p.participantId });
      await loadOverview();
    } catch (err) {
      if (err instanceof AdminAuthError) handleUnauthorized();
      else window.alert('Unlock failed — is the server running?');
    } finally {
      setUnlockBusy(null);
    }
  };

  const doWipeDemo = async () => {
    if (wipeBusy) return;
    const ok = window.confirm('Remove ALL free-demo participants? Real event data is untouched.');
    if (!ok) return;
    setWipeBusy(true);
    try {
      await adminWipeDemo();
      await loadOverview();
    } catch (err) {
      if (err instanceof AdminAuthError) handleUnauthorized();
      else window.alert('Demo wipe failed — is the server running?');
    } finally {
      setWipeBusy(false);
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
    const isBootstrap = mode === 'bootstrap';
    return (
      <div className="lab-screen">
        <section className="lab-card">
          <header className="lab-head">
            <div>
              <h1 className="lab-title">Admin Console</h1>
              <div className="lab-subtitle">
                {isBootstrap
                  ? 'First-time setup · Create Super Admin'
                  : 'Hawkins National Laboratory · Restricted'}
              </div>
            </div>
            <span className="signal-tag">{isBootstrap ? 'Setup' : 'Locked'}</span>
          </header>

          <form onSubmit={submitGate}>
            {isBootstrap && (
              <>
                <label className="code-field-label" htmlFor="admin-name">Display name</label>
                <input
                  id="admin-name"
                  className="code-input"
                  type="text"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder="e.g. Event Coordinator"
                  autoComplete="off"
                  autoFocus
                />
              </>
            )}
            <label className="code-field-label" htmlFor="admin-email">Email</label>
            <input
              id="admin-email"
              className="code-input"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="super@admin.lab"
              autoComplete="username"
              autoFocus={!isBootstrap}
            />
            <label className="code-field-label" htmlFor="admin-pass">
              {isBootstrap ? 'Password (min 8 characters)' : 'Password'}
            </label>
            <input
              id="admin-pass"
              className="code-input"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
            <div className="actions">
              <button className="btn" type="submit" disabled={gateBusy}>
                {gateBusy
                  ? 'Authenticating…'
                  : isBootstrap
                    ? 'Create Super Admin'
                    : 'Unlock Console'}
              </button>
            </div>
            {!isBootstrap && (
              <p className="admin-empty" style={{ padding: '10px 0 0' }}>
                No account? A super admin must add you first.
              </p>
            )}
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
          {(overview?.demoCount ?? 0) > 0 && (
            <span className="stat">{overview.demoCount} demo</span>
          )}
          {connError && <span className="stat crit">connection issue</span>}
        </div>

        <div className="admin-actions">
          {adminInfo && (
            <span className="admin-badge ok" title={adminInfo.email}>
              {adminInfo.displayName}
              {adminInfo.role === 'super_admin' ? ' ★' : ''}
            </span>
          )}
          <button
            className="admin-btn primary"
            onClick={doStart}
            disabled={startBusy || started}
          >
            {started ? 'Test Started' : startBusy ? 'Starting…' : 'Start Test'}
          </button>
          <button className="admin-btn" onClick={() => exportFile('csv')}>Export CSV</button>
          {(overview?.demoCount ?? 0) > 0 && (
            <button className="admin-btn" onClick={doWipeDemo} disabled={wipeBusy}>
              {wipeBusy ? 'Wiping…' : `Wipe Demo (${overview.demoCount})`}
            </button>
          )}
          <button className="admin-btn danger" onClick={doReset} disabled={resetBusy}>
            {resetBusy ? 'Resetting…' : 'Reset'}
          </button>
          <button className="admin-btn" onClick={signOut}>Sign Out</button>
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
        <button className={`admin-tab ${tab === 'tools' ? 'active' : ''}`} onClick={() => setTab('tools')}>Stages & Tools</button>
      </nav>

      <main className="admin-content">
        {tab === 'monitor' && <MonitorTable overview={overview} onUnlock={doUnlock} unlockBusy={unlockBusy} />}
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
        {tab === 'tools' && <AdminTools adminInfo={adminInfo} onUnauthorized={handleUnauthorized} onChanged={loadOverview} />}
      </main>
    </div>
  );
}
