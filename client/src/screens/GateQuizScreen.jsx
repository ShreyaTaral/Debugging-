import { useEffect, useRef, useState } from 'react';
import { useQuestionTimer } from '../hooks/useQuestionTimer';
import { DockedWalkie } from '../components/DockedWalkie';
import { SporeOverlay } from '../components/SporeOverlay';
import { clearDraft, readDraft, writeDraft } from '../api/drafts';

const isCodeType = (q) => q?.type === 'shortcode' || q?.type === 'longcode';

export function GateQuizScreen({ state, onSubmit }) {
  const {
    question,
    questionIndex,
    questionTotal,
    timeLimitSec,
    deadline,
    remainingMs: serverRemainingMs,
  } = state;

  const isQuiz = state.screen === 'quiz';

  const initFor = (q) => {
    if (!q) return '';
    if (q.type === 'mcq') return null;
    return q.buggyCode || '';
  };

  const [value, setValue] = useState(() => initFor(question));
  const [busy, setBusy] = useState(false);
  const valueRef = useRef(value);
  const lockedRef = useRef(false);
  const lastQidRef = useRef(question?.id ?? null);

  const qid = question?.id ?? null;
  if (qid !== lastQidRef.current) {
    lastQidRef.current = qid;
    lockedRef.current = false;
    let initVal = initFor(question);
    // Crash recovery: restore any locally drafted answer for this question.
    if (isCodeType(question)) {
      const saved = readDraft(qid);
      if (saved && saved.trim() && saved !== initVal) initVal = saved;
    }
    valueRef.current = initVal;
    setValue(initVal);
    if (busy) setBusy(false);
  }

  // Debounced local draft save while typing (cleared on submit).
  useEffect(() => {
    if (!isQuiz || !qid || !isCodeType(question)) return;
    const initVal = initFor(question);
    const current = valueRef.current;
    const t = setTimeout(() => {
      if (current && current !== initVal) writeDraft(qid, current);
      else clearDraft(qid);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, qid, isQuiz]);

  const canLock =
    question?.type === 'mcq'
      ? valueRef.current !== null
      : typeof valueRef.current === 'string' && valueRef.current.trim().length > 0;

  const commit = async (choice) => {
    if (lockedRef.current || !isQuiz || busy || !question) return;
    lockedRef.current = true;
    setBusy(true);
    try {
      await onSubmit(question.id, choice);
      clearDraft(question.id); // answer is on the server — drop the local draft
    } catch {
      lockedRef.current = false;
    } finally {
      setBusy(false);
    }
  };

  const remainingMs = useQuestionTimer(
    isQuiz ? deadline : null,
    () => commit(valueRef.current),
    serverRemainingMs
  );

  const displayMs = isQuiz && deadline ? remainingMs : timeLimitSec * 1000;
  const sec = Math.max(0, Math.ceil(displayMs / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  const urgent = isQuiz && sec <= 30;

  const handleChange = (v) => {
    if (!isQuiz || lockedRef.current || busy) return;
    valueRef.current = v;
    setValue(v);
  };

  const handleReset = () => {
    if (!isQuiz || lockedRef.current || busy || !question || question.type === 'mcq') return;
    const original = question.buggyCode || '';
    valueRef.current = original;
    setValue(original);
  };

  useEffect(() => {
    if (!isQuiz || !question) return;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return;
      if (!canLock || lockedRef.current) return;
      e.preventDefault();
      commit(valueRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQuiz, qid, busy, canLock]);

  if (!question) return null;

  const isMcq = question.type === 'mcq';

  return (
    <div className="gate-quiz-scene">
      <div className="gq-bg" aria-hidden="true">
        <img
          src="/assets/gate-room.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/assets/control-room-2.jpg';
          }}
        />
      </div>
      <div className="gq-vignette" aria-hidden="true" />
      <div className="gq-grain" aria-hidden="true" />
      <SporeOverlay variant="heavy" />

      <DockedWalkie />

      <section className="ps-window" aria-label="Gate shutdown PowerShell console">
        <header className="ps-titlebar">
          <span className="ps-title">Windows PowerShell — Gate Shutdown</span>
          <span className="ps-controls" aria-hidden="true">
            <i>─</i>
            <i>□</i>
            <i>✕</i>
          </span>
        </header>

        <div className="ps-body" key={question.id}>
          <div className="ps-line">
            <span className="ps-prompt">PS C:\Hawkins\Gate&gt;</span>{' '}
            <span className="ps-cmd">
              .\shutdown.ps1 --sequence {String(questionIndex + 1).padStart(2, '0')}
            </span>
          </div>

          <div className="ps-stat-row">
            <span className="ps-label">SEQUENCE</span>
            <span className="ps-value">
              {String(questionIndex + 1).padStart(2, '0')} / {String(questionTotal).padStart(2, '0')}
            </span>
            <span className="ps-label ps-gap">TIME REMAINING</span>
            <span className={`ps-value ps-clock ${urgent ? 'crit' : ''}`}>{mm}:{ss}</span>
          </div>

          <div className="ps-blocks" aria-hidden="true">
            {Array.from({ length: questionTotal }).map((_, i) => (
              <span
                key={i}
                className={`ps-block ${i < questionIndex ? 'done' : ''} ${
                  i === questionIndex ? 'active' : ''
                }`}
              />
            ))}
          </div>

          <div className="ps-sep" aria-hidden="true">────────────────────────────────────────────</div>

          <div className="ps-task">
            <span className="ps-tag">[{question.language}]</span>
            <span className="ps-prompt-text">{question.prompt}</span>
          </div>

          <div className="ps-editor-head">
            <span className="ps-editor-label" aria-hidden="true">── code ──────────────────────────────────</span>
            {!isMcq && (
              <button
                type="button"
                className="ps-reset-btn"
                onClick={handleReset}
                title="Restore the original buggy code"
              >
                Reset code
              </button>
            )}
          </div>

          {!isMcq && (
            <textarea
              className="ps-editor"
              value={value || ''}
              onChange={(e) => handleChange(e.target.value)}
              spellCheck={false}
              rows={10}
            />
          )}

          {isMcq && (
            <div className="ps-options">
              {question.options.map((opt, i) => (
                <button
                  key={i}
                  type="button"
                  className={`ps-option ${value === i ? 'selected' : ''}`}
                  onClick={() => handleChange(i)}
                >
                  <span>{'ABCD'[i]}</span>
                  <code>{opt}</code>
                </button>
              ))}
            </div>
          )}

          <div className="ps-actions">
            <span className="ps-hint">
              {canLock ? 'Ctrl+Enter to transmit' : 'Enter the corrected code'}
            </span>
            <button
              className="ps-lock-btn"
              onClick={() => commit(valueRef.current)}
              disabled={!canLock || busy}
            >
              {busy ? 'TRANSMITTING...' : 'Lock in & continue'}
            </button>
          </div>

          <div className="ps-line ps-last">
            <span className="ps-prompt">PS C:\Hawkins\Gate&gt;</span>{' '}
            <span className="ps-cursor">_</span>
          </div>
        </div>
      </section>
    </div>
  );
}