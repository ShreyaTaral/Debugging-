import { useEffect, useState } from 'react';

function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function fmtDuration(ms) {
  if (ms == null || ms < 0) return '—';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export function MonitorTable({ overview, onUnlock, unlockBusy }) {
  const [now, setNow] = useState(() => Date.now());

  // tick every second so the quiz countdowns move between 4s overview polls
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!overview) return <p className="admin-empty">Loading overview…</p>;

  const rows = [...overview.participants].sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  if (rows.length === 0) {
    return <p className="admin-empty">No participants yet. Waiting for subjects to join.</p>;
  }

  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Subject</th>
            <th>Status</th>
            <th>Progress</th>
            <th>Correct</th>
            <th>Timeout</th>
            <th>Pending</th>
            <th>Score</th>
            <th>Clock</th>
            <th>Session</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p, i) => {
            const rem = p.deadline ? p.deadline - now : null;
            const badge =
              p.screen === 'submitted' ? 'ok' :
              p.screen === 'quiz' ? 'live' : 'idle';
            const duration =
              p.submittedAt && p.beganAt ? p.submittedAt - p.beganAt : null;

            return (
              <tr key={p.participantId}>
                <td className="num">{i + 1}</td>
                <td>
                  <div className="mon-name">{p.username}</div>
                  <div className="mon-college">{p.collegeCode}</div>
                </td>
                <td><span className={`admin-badge ${badge}`}>{p.screen}</span></td>
                <td className="mon-progress">
                  L{p.level} · Q{(p.questionIndex ?? 0) + 1}/{p.questionTotal ?? '?'} · {p.answered} answered
                </td>
                <td className="num">{p.correct}</td>
                <td className="num">{p.timeouts}</td>
                <td className="num">
                  {p.pendingReview > 0
                    ? <span className="admin-badge warn">{p.pendingReview}</span>
                    : 0}
                </td>
                <td className="num">{p.score}</td>
                <td>
                  {p.screen === 'quiz' && rem != null ? (
                    <span className={`clock ${rem <= 10000 ? 'crit' : ''}`}>{fmtClock(rem)}</span>
                  ) : p.screen === 'submitted' ? (
                    <span className="mon-time">{fmtDuration(duration)}</span>
                  ) : '—'}
                </td>
                <td>
                  {onUnlock && (
                    <button
                      className="admin-btn"
                      onClick={() => onUnlock(p)}
                      disabled={unlockBusy === p.participantId}
                      title="Release this participant's device lock so they can log back in (crashed PC, forgotten PIN)"
                    >
                      {unlockBusy === p.participantId ? 'Unlocking…' : 'Unlock'}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}