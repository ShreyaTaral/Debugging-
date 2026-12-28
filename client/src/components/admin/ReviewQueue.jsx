import { useCallback, useEffect, useState } from 'react';
import { AdminAuthError, adminAiGrade, adminReview, adminScore } from '../../api/admin';

function CodeBlock({ code, errorLine }) {
  const lines = (code || '').split('\n');
  return (
    <div className="code-lines mini">
      {lines.map((line, i) => (
        <div key={i} className={`code-line ${errorLine === i + 1 ? 'error' : ''}`}>
          <span className="code-ln">{i + 1}</span>
          <code>{line || ' '}</code>
        </div>
      ))}
    </div>
  );
}

export function ReviewQueue({ onUnauthorized, onChanged, refreshKey }) {
  const [items, setItems] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState('');
  const [aiBusyKey, setAiBusyKey] = useState(null);
  const [aiAllBusy, setAiAllBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState('');

  const load = useCallback(async (revealNow) => {
    setError('');
    try {
      const data = await adminReview(revealNow);
      setItems(data.items);
      setPendingCount(data.pendingCount);
    } catch (err) {
      if (err instanceof AdminAuthError) onUnauthorized?.();
      else setError('Could not load review queue.');
    }
  }, [onUnauthorized]);

  useEffect(() => { load(reveal); }, [load, reveal, refreshKey]);

  const keyFor = (item) => `${item.participantId}|${item.questionId}`;

  const setDraft = (item, patch) => {
    const k = keyFor(item);
    setDrafts(prev => ({ ...prev, [k]: { earned: '', note: '', ...prev[k], ...patch } }));
  };

  const save = async (item) => {
    const k = keyFor(item);
    const d = drafts[k] || { earned: '', note: '' };
    const earned = Number(d.earned);

    if (d.earned === '' || !Number.isInteger(earned) || earned < 0 || earned > item.pointsPossible) {
      setError(`Score must be a whole number between 0 and ${item.pointsPossible}.`);
      return;
    }
    setError('');
    setSavingKey(k);
    try {
      await adminScore({
        participantId: item.participantId,
        questionId: item.questionId,
        earned,
        note: d.note?.trim() || undefined,
      });
      setItems(prev => (prev || []).filter(x => keyFor(x) !== k));
      setPendingCount(c => Math.max(0, c - 1));
      setDrafts(prev => { const n = { ...prev }; delete n[k]; return n; });
      onChanged?.();
    } catch (err) {
      if (err instanceof AdminAuthError) onUnauthorized?.();
      else setError('Save failed — is the server running?');
    } finally {
      setSavingKey(null);
    }
  };

  const handleAiError = (err) => {
    if (err instanceof AdminAuthError) {
      onUnauthorized?.();
      return true;
    }
    if (err?.error === 'ai_not_configured') {
      setError('AI grading is not configured — set GEMINI_API_KEY in server/.env and restart.');
      return true;
    }
    if (err?.error === 'answer_not_pending') {
      return false; // already graded elsewhere — caller just refreshes
    }
    setError(`AI grading failed${err?.data?.message ? `: ${err.data.message}` : ' — is the server running?'}`);
    return true;
  };

  const aiGradeOne = async (item) => {
    const k = keyFor(item);
    setAiBusyKey(k);
    setAiMsg('');
    setError('');
    try {
      const r = await adminAiGrade({ participantId: item.participantId, questionId: item.questionId });
      setItems(prev => (prev || []).filter(x => keyFor(x) !== k));
      setPendingCount(c => Math.max(0, c - 1));
      setAiMsg(
        `AI scored ${item.questionId}: ${r.earned}/${r.max} · efficiency ${r.efficiency} · ` +
        `${r.remainingErrors} remaining error(s) · confidence ${r.confidence}`
      );
      onChanged?.();
    } catch (err) {
      if (!handleAiError(err) && err?.error === 'answer_not_pending') {
        setItems(prev => (prev || []).filter(x => keyFor(x) !== k));
        setPendingCount(c => Math.max(0, c - 1));
        setAiMsg('That answer was already graded — queue refreshed.');
      }
    } finally {
      setAiBusyKey(null);
    }
  };

  const aiGradeAll = async () => {
    if (aiAllBusy) return;
    setAiAllBusy(true);
    setAiMsg('');
    setError('');
    try {
      const r = await adminAiGrade({ all: true });
      setAiMsg(
        r.graded > 0
          ? `AI graded ${r.graded} answer(s)${r.failed ? ` · ${r.failed} failed` : ''} · model ${r.model}`
          : 'Nothing pending for AI grading.'
      );
      if (r.failed > 0) setError(`${r.failed} answer(s) could not be graded — refresh and retry.`);
      await load(reveal);
      onChanged?.();
    } catch (err) {
      handleAiError(err);
    } finally {
      setAiAllBusy(false);
    }
  };

  return (
    <div className="review-wrap">
      <div className="review-toolbar">
        <div className="review-count">
          Pending reviews: <strong>{pendingCount}</strong>
        </div>
        <div className="review-tools">
          <label className="reveal-toggle">
            <input
              type="checkbox"
              checked={reveal}
              onChange={e => setReveal(e.target.checked)}
            />
            Reveal names
          </label>
          <button
            className="admin-btn primary"
            onClick={aiGradeAll}
            disabled={aiAllBusy || pendingCount === 0}
            title="Grade every pending code answer with Gemini (logic, errors, efficiency)"
          >
            {aiAllBusy ? 'AI grading…' : 'AI Grade All'}
          </button>
          <button className="admin-btn" onClick={() => load(reveal)}>Refresh</button>
        </div>
      </div>

      {error && <p className="form-error">{error}</p>}
      {aiMsg && <p className="ai-status">{aiMsg}</p>}

      {items === null && <p className="admin-empty">Loading review queue…</p>}
      {items && items.length === 0 && (
        <p className="admin-empty">No pending reviews — every code answer is scored.</p>
      )}

      {items && items.map(item => {
        const k = keyFor(item);
        const d = drafts[k] || { earned: '', note: '' };
        const saving = savingKey === k;

        return (
          <article key={k} className="review-card">
            <header className="review-head">
              <div>
                <span className="review-subject">{item.participantLabel}</span>
                {item.collegeCode && <span className="mon-college"> · {item.collegeCode}</span>}
                <span className="review-qid"> · {item.questionId}</span>
              </div>
              <div className="review-meta">
                L{item.level} · {item.language} · max {item.pointsPossible} pts
              </div>
            </header>

            <p className="review-prompt">{item.prompt}</p>

            <div className="review-grid">
              <div className="review-col">
                <h4>Buggy code</h4>
                <CodeBlock code={item.buggyCode} errorLine={item.errorLine} />
              </div>
              <div className="review-col">
                <h4>Student answer</h4>
                {item.timeout
                  ? <div className="review-answer muted">Timed out — no answer submitted.</div>
                  : <pre className="review-answer">{item.studentAnswer}</pre>}
              </div>
              <div className="review-col">
                <h4>Reference fix</h4>
                <pre className="review-answer">{item.referenceFix || '—'}</pre>
              </div>
            </div>

            <div className="review-score-row">
              <label className="score-label">
                Score
                <input
                  className="score-input"
                  type="number"
                  min={0}
                  max={item.pointsPossible}
                  step={1}
                  value={d.earned}
                  onChange={e => setDraft(item, { earned: e.target.value })}
                />
                <span className="score-max">/ {item.pointsPossible}</span>
              </label>

              <button className="chip-btn" onClick={() => setDraft(item, { earned: '0' })}>0</button>
              <button className="chip-btn" onClick={() => setDraft(item, { earned: String(Math.floor(item.pointsPossible / 2)) })}>Half</button>
              <button className="chip-btn" onClick={() => setDraft(item, { earned: String(item.pointsPossible) })}>Full</button>

              <input
                className="review-note"
                type="text"
                placeholder="Optional note…"
                value={d.note}
                onChange={e => setDraft(item, { note: e.target.value })}
              />

              <button
                className="admin-btn"
                onClick={() => aiGradeOne(item)}
                disabled={saving || aiBusyKey !== null}
                title="Grade this answer with Gemini — judges logic, remaining errors and efficiency only"
              >
                {aiBusyKey === k ? 'AI grading…' : 'AI Grade'}
              </button>

              <button
                className="admin-btn primary"
                onClick={() => save(item)}
                disabled={saving || aiBusyKey !== null}
              >
                {saving ? 'Saving…' : 'Save score'}
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}