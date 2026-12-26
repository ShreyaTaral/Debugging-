import { useEffect, useRef, useState } from 'react';
import { useQuestionTimer } from '../hooks/useQuestionTimer';
import { DockedWalkie } from '../components/DockedWalkie';

export function LabDoorQuizScreen({ state, onSubmit }) {
  const {
    question,
    questionIndex,
    questionTotal,
    timeLimitSec,
    deadline,
    remainingMs: serverRemainingMs,
  } = state;

  const isQuiz = state.screen === 'quiz';

  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const selectedRef = useRef(null);
  const lockedRef = useRef(false);
  const lastQidRef = useRef(null);

  const qid = question?.id ?? null;
  if (qid !== lastQidRef.current) {
    lastQidRef.current = qid;
    selectedRef.current = null;
    lockedRef.current = false;
    if (selected !== null) setSelected(null);
    if (busy) setBusy(false);
  }

  const commit = async (choice) => {
    if (lockedRef.current || !isQuiz || busy || !question) return;
    lockedRef.current = true;
    setBusy(true);
    try {
      await onSubmit(question.id, choice);
    } catch {
      lockedRef.current = false;
    } finally {
      setBusy(false);
    }
  };

  const remainingMs = useQuestionTimer(
    isQuiz ? deadline : null,
    () => commit(selectedRef.current),
    serverRemainingMs
  );

  const displayMs = isQuiz && deadline ? remainingMs : timeLimitSec * 1000;
  const sec = Math.max(0, Math.ceil(displayMs / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  const urgent = isQuiz && sec <= 5;

  const handleSelect = (i) => {
    if (!isQuiz || lockedRef.current || busy) return;
    setSelected(i);
    selectedRef.current = i;
  };

  useEffect(() => {
    if (!isQuiz || !question) return;
    const onKey = (e) => {
      if (e.key !== 'Enter') return;
      if (selectedRef.current === null || lockedRef.current) return;
      e.preventDefault();
      commit(selectedRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQuiz, qid, busy]);

  if (!question) return null;

  return (
    <div className="lab-door-scene">
      <div className="door-bg" aria-hidden="true">
        <img src="/assets/lab-door.jpg" alt="" />
      </div>
      <div className="door-vignette" aria-hidden="true" />
      <div className="door-grain" aria-hidden="true" />

      <DockedWalkie />

      <section className="terminal-overlay" aria-label="Security Access Terminal">
        <div className="terminal-bezel" key={question.id}>
          <div className="terminal-screen">
            <div className="term-top">
              <div className="term-timer">
                <span className="term-label">TIME REMAINING</span>
                <div className={`term-clock ${urgent ? 'crit' : ''}`}>
                  {mm}:{ss}
                </div>
              </div>
              <div className="term-progress">
                <span className="term-label">
                  SEQUENCE {String(questionIndex + 1).padStart(2, '0')} /{' '}
                  {String(questionTotal).padStart(2, '0')}
                </span>
                <div className="term-blocks">
                  {Array.from({ length: questionTotal }).map((_, i) => (
                    <span
                      key={i}
                      className={`term-block ${
                        i < questionIndex ? 'done' : ''
                      } ${i === questionIndex ? 'active' : ''}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="term-divider" />

            <div className="term-q-head">
              <span className="term-chip">{question.language}</span>
              <span className="term-qnum">
                OVERRIDE CODE {String(questionIndex + 1).padStart(2, '0')}
              </span>
            </div>

            <h2 className="term-prompt">{question.prompt}</h2>

            {question.code && (
              <pre className="term-code">
                <code>{question.code}</code>
              </pre>
            )}

            <div className="term-options" role="radiogroup" aria-label="Override options">
              {question.options.map((opt, i) => {
                const isSel = selected === i;
                return (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={isSel}
                    className={`term-option ${isSel ? 'selected' : ''}`}
                    onClick={() => handleSelect(i)}
                  >
                    <span className="term-key">{'ABCD'[i]}</span>
                    <code className="term-opt-text">{opt}</code>
                  </button>
                );
              })}
            </div>

            <div className="term-actions">
              <span className="term-hint">
                {selected !== null ? 'ENTER TO LOCK IN' : 'SELECT OVERRIDE CODE'}
              </span>
              <button
                className="term-lock-btn"
                onClick={() => commit(selectedRef.current)}
                disabled={selected === null || busy}
              >
                LOCK IN &amp; CONTINUE
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="door-blackout" aria-hidden="true" />
    </div>
  );
}