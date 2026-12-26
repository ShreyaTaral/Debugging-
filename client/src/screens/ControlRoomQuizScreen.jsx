import { useEffect, useRef, useState } from 'react';
import { useQuestionTimer } from '../hooks/useQuestionTimer';
import { DockedWalkie } from '../components/DockedWalkie';
import { SporeOverlay } from '../components/SporeOverlay';

export function ControlRoomQuizScreen({ state, onSubmit }) {
  const {
    question,
    questionIndex,
    questionTotal,
    timeLimitSec,
    deadline,
    remainingMs: serverRemainingMs,
  } = state;

  const isQuiz = state.screen === 'quiz';

  const [value, setValue] = useState(() =>
    question?.type === 'longcode' ? question.buggyCode || '' : ''
  );
  const [busy, setBusy] = useState(false);
  const [alertFlicker, setAlertFlicker] = useState(false);
  const valueRef = useRef(value);
  const lockedRef = useRef(false);
  const lastQidRef = useRef(question?.id ?? null);

  const qid = question?.id ?? null;
  if (qid !== lastQidRef.current) {
    lastQidRef.current = qid;
    lockedRef.current = false;
    const initVal = question?.type === 'longcode' ? question.buggyCode || '' : '';
    valueRef.current = initVal;
    setValue(initVal);
    if (busy) setBusy(false);
  }

  useEffect(() => {
    if (!isQuiz) return;
    const t = setTimeout(() => setAlertFlicker(true), 4500);
    return () => clearTimeout(t);
  }, [isQuiz]);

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
  const urgent = isQuiz && sec <= 10;

  const handleChange = (v) => {
    if (!isQuiz || lockedRef.current || busy) return;
    valueRef.current = v;
    setValue(v);
  };

  useEffect(() => {
    if (!isQuiz || !question) return;
    const onKey = (e) => {
      if (question.type === 'longcode') {
        if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return;
      } else {
        if (e.key !== 'Enter') return;
      }
      if (!canLock || lockedRef.current) return;
      e.preventDefault();
      commit(valueRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQuiz, qid, busy, canLock]);

  if (!question) return null;

  const buggyLines = (question.buggyCode || '').split('\n');

  return (
    <div className={`control-room-scene cr-quiz-mode ${alertFlicker ? 'cr-flicker-active' : ''}`}>
      <div className="cr-bg" aria-hidden="true">
        <img src="/assets/control-room-2.jpg" alt="" />
      </div>
      <div className="cr-vignette" aria-hidden="true" />
      <div className="cr-grain" aria-hidden="true" />
      <SporeOverlay />
      {alertFlicker && <div className="cr-emergency-flicker" aria-hidden="true" />}

      <DockedWalkie />

      <section className="crt-monitor" aria-label="Control console CRT">
        {/* bezel stays static — only the screen inside re-mounts/animates per question */}
        <div className="crt-bezel">
          <div className="crt-screen" key={question.id}>
            <header className="crt-header">
              <span>HAWKINS LAB // CONTROL CONSOLE</span>
              <span className={`crt-status ${urgent ? 'crit' : ''}`}>
                {urgent ? '!! BREACH CRITICAL !!' : 'DOOR LOCKDOWN // DEMOGORGON'}
              </span>
            </header>

            <div className="crt-top">
              <div className="crt-timer-box">
                <span className="crt-label">OVERRIDE TIMER</span>
                <div className={`crt-clock ${urgent ? 'crit' : ''}`}>
                  {mm}:{ss}
                </div>
              </div>
              <div className="crt-progress">
                <span className="crt-label">
                  LOCK {String(questionIndex + 1).padStart(2, '0')} /{' '}
                  {String(questionTotal).padStart(2, '0')}
                </span>
                <div className="crt-blocks">
                  {Array.from({ length: questionTotal }).map((_, i) => (
                    <span
                      key={i}
                      className={`crt-block ${
                        i < questionIndex ? 'done' : ''
                      } ${i === questionIndex ? 'active' : ''}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="crt-divider" />

            <div className="crt-q-head">
              <span className="crt-chip">{question.language}</span>
              <span className="crt-qnum">
                SEQUENCE {String(questionIndex + 1).padStart(2, '0')}
              </span>
            </div>

            <h2 className="crt-prompt">{question.prompt}</h2>

            {question.type === 'shortcode' && (
              <>
                <div className="crt-code-lines">
                  {buggyLines.map((line, i) => {
                    const isErr = question.errorLine === i + 1;
                    return (
                      <div key={i} className={`crt-code-line ${isErr ? 'error' : ''}`}>
                        <span className="crt-ln">{i + 1}</span>
                        <code>{line || ' '}</code>
                      </div>
                    );
                  })}
                </div>

                <label className="crt-field-label" htmlFor="crt-fix">
                  CORRECTED LINE
                </label>
                <input
                  id="crt-fix"
                  className="crt-input"
                  type="text"
                  value={value || ''}
                  onChange={(e) => handleChange(e.target.value)}
                  placeholder="> type corrected line..."
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                />
              </>
            )}

            {question.type === 'longcode' && (
              <textarea
                className="crt-editor"
                value={value || ''}
                onChange={(e) => handleChange(e.target.value)}
                spellCheck={false}
                rows={12}
              />
            )}

            {question.type === 'mcq' && (
              <div className="crt-options">
                {question.options.map((opt, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`crt-option ${value === i ? 'selected' : ''}`}
                    onClick={() => handleChange(i)}
                  >
                    <span>{'ABCD'[i]}</span>
                    <code>{opt}</code>
                  </button>
                ))}
              </div>
            )}

            <div className="crt-actions">
              <span className="crt-hint">
                {canLock ? 'ENTER TO TRANSMIT LOCK' : 'ENTER CORRECTION'}
              </span>
              <button
                className="crt-lock-btn"
                onClick={() => commit(valueRef.current)}
                disabled={!canLock || busy}
              >
                {busy ? 'TRANSMITTING...' : 'LOCK IN & CONTINUE'}
              </button>
            </div>
          </div>

          <div className="crt-vents" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <i className="crt-led" />
          </div>
        </div>
      </section>
    </div>
  );
}