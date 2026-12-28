import { useCallback, useEffect, useState } from 'react';
import {
  AdminAuthError,
  adminLeaderboard,
  adminPreview,
  adminPublish,
} from '../../api/admin';

function fmtWhen(ms) {
  return ms ? new Date(ms).toLocaleString() : '—';
}

function Standings({ data, live }) {
  const rows = data.rows || [];
  const top3 = data.top3 || [];

  return (
    <>
      <div className="results-status">
        {live
          ? <span className="admin-badge warn">LIVE PREVIEW — not published</span>
          : <span className="admin-badge ok">PUBLISHED · {fmtWhen(data.publishedAt)}</span>}
        <span className="results-totals">
          {data.totalParticipants} participants · {data.completed} completed · max {data.totalPossible} pts
        </span>
      </div>

      {top3.length > 0 && (
        <div className="podium">
          {top3.map(r => (
            <div key={r.participantId} className={`podium-card rank-${r.rank}`}>
              <div className="podium-rank">#{r.rank}</div>
              <div className="podium-name">{r.username}</div>
              <div className="podium-college">{r.collegeCode}</div>
              <div className="podium-score">{r.score} <span>/ {r.totalPossible}</span></div>
              <div className="podium-time">{r.timeFormatted || 'in progress'}</div>
            </div>
          ))}
        </div>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Subject</th>
              <th>Score</th>
              <th>Efficiency</th>
              <th>Correct</th>
              <th>Timeout</th>
              <th>Pending</th>
              <th>Time</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.participantId}>
                <td className="num">{r.rank}</td>
                <td>
                  <div className="mon-name">{r.username}</div>
                  <div className="mon-college">{r.collegeCode}</div>
                </td>
                <td className="num">{r.score} / {r.totalPossible}</td>
                <td>
                  {r.efficiency
                    ? <span className={`admin-badge ${r.efficiency === 'optimal' ? 'ok' : r.efficiency === 'inefficient' ? 'warn' : 'idle'}`}>{r.efficiency}</span>
                    : <span className="admin-badge idle">—</span>}
                </td>
                <td className="num">{r.correct}</td>
                <td className="num">{r.timeouts}</td>
                <td className="num">
                  {r.pendingReview > 0
                    ? <span className="admin-badge warn">{r.pendingReview}</span>
                    : 0}
                </td>
                <td>{r.timeFormatted || '—'}</td>
                <td>
                  <span className={`admin-badge ${r.status === 'completed' ? 'ok' : 'idle'}`}>
                    {r.status === 'completed' ? 'completed' : 'in progress'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function ResultsPanel({ pendingCount, onUnauthorized, refreshKey }) {
  const [published, setPublished] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(null); // 'preview' | 'publish' | 'load'
  const [force, setForce] = useState(false);
  const [error, setError] = useState('');

  const loadStored = useCallback(async () => {
    setBusy('load');
    try {
      const data = await adminLeaderboard();
      setPublished(data.published ? data : null);
    } catch (err) {
      if (err instanceof AdminAuthError) onUnauthorized?.();
    } finally {
      setBusy(null);
    }
  }, [onUnauthorized]);

  useEffect(() => { loadStored(); }, [loadStored, refreshKey]);

  const doPreview = async () => {
    setError('');
    setBusy('preview');
    try {
      const data = await adminPreview();
      setPreview(data);
      setPublished(null);
    } catch (err) {
      if (err instanceof AdminAuthError) onUnauthorized?.();
      else setError('Preview failed.');
    } finally {
      setBusy(null);
    }
  };

  const doPublish = async () => {
    setError('');
    setBusy('publish');
    try {
      const data = await adminPublish(force);
      setPublished(data);
      setPreview(null);
    } catch (err) {
      if (err instanceof AdminAuthError) onUnauthorized?.();
      else if (err.error === 'pending_reviews') {
        setError(`${err.data?.pendingCount ?? 'Some'} answers still pending review. Score them first, or tick "Force publish".`);
      } else {
        setError('Publish failed.');
      }
    } finally {
      setBusy(null);
    }
  };

  const blocked = pendingCount > 0 && !force;
  const shown = published || preview;

  return (
    <div className="results-wrap">
      <div className="results-controls">
        <button className="admin-btn" onClick={doPreview} disabled={busy !== null}>
          {busy === 'preview' ? 'Computing…' : 'Preview standings'}
        </button>

        <button className="admin-btn primary" onClick={doPublish} disabled={busy !== null || blocked}>
          {busy === 'publish' ? 'Generating…' : 'Generate final leaderboard'}
        </button>

        {pendingCount > 0 && (
          <label className="force-toggle">
            <input
              type="checkbox"
              checked={force}
              onChange={e => setForce(e.target.checked)}
            />
            Force publish ({pendingCount} pending review{pendingCount === 1 ? '' : 's'})
          </label>
        )}
      </div>

      {error && <p className="form-error">{error}</p>}

      {busy === 'load' && !shown && <p className="admin-empty">Checking published results…</p>}
      {!shown && busy !== 'load' && (
        <p className="admin-empty">
          No leaderboard generated yet. Review all pending answers, then click <strong>Generate final leaderboard</strong>.
        </p>
      )}

      {shown && (
        <div className="results-body">
          <Standings data={shown} live={!published} />
        </div>
      )}
    </div>
  );
}