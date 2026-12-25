import { useEffect, useRef, useState } from 'react';
import { useQuestionTimer } from '../hooks/useQuestionTimer';

function buildIntroDialogue(username) {
  return [
    {
      kind: 'unknown',
      text: `${username}, do you copy? You've reached the main gate. Over.`,
      ms: 2600,
    },
    {
      kind: 'you',
      text: 'Yes, I am at the main gate.',
      ms: 2000,
    },
    {
      kind: 'unknown',
      text: 'The blast door is sealed. Use the wall terminal to override the security lock. Over.',
      ms: 2900,
    },
    {
      kind: 'unknown',
      text: 'Solve the lab sequence — 30 seconds per lock. Do not fail. Over and out.',
      ms: 2700,
    },
  ];
}

export function LabDoorQuizScreen({ state, username = 'subject', onBegin, onSubmit }) {
  const {
    question,
    questionIndex,
    questionTotal,
    timeLimitSec,
    deadline,
    remainingMs: serverRemainingMs,
  } = state;

  const isQuiz = state.screen === 'quiz';

  const onBeginRef = useRef(onBegin);
  onBeginRef.current = onBegin;

  // intro dialogue state
  const [introStep, setIntroStep] = useState(-1);
  const [introDone, setIntroDone] = useState(false);
  const beginCalledRef = useRef(false);
  const dialogue = buildIntroDialogue(username);

  useEffect(() => {
    if (isQuiz) return;
    let cancelled = false;
    const timers = [];
    beginCalledRef.current = false;
    setIntroStep(-1);
    setIntroDone(false);

    let acc = 900;
    dialogue.forEach((line, i) => {
      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          setIntroStep(i);
        }, acc)
      );
      acc += line.ms;
    });

    timers.push(
      setTimeout(() => {
        if (cancelled) return;
        setIntroStep(-1);
        setIntroDone(true);
        if (!beginCalledRef.current) {
          beginCalledRef.current = true;
          onBeginRef.current?.();
        }
      }, acc + 300)
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQuiz, username]);

  // quiz state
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

  const activeLine =
    !isQuiz && introStep >= 0 && introStep < dialogue.length
      ? dialogue[introStep]
      : null;
  const speakingKind = activeLine ? activeLine.kind : null;

  return (
    <div className="lab-door-scene">
      <div className="door-bg" aria-hidden="true">
        <img src="/assets/lab-door.jpg" alt="" />
      </div>
      <div className="door-vignette" aria-hidden="true" />
      <div className="door-grain" aria-hidden="true" />

      {/* Docked walkie — idle in the corner, lifts + LED reacts while someone speaks */}
      <div
        className={`walkie-cutscene docked-overlay ${
          speakingKind ? `speaking speaking-${speakingKind}` : ''
        }`}
        aria-hidden="true"
      >
        <div className="walkie-stage">
          <div className="walkie-rig docked">
            <div className="antenna-assembly">
              <div className="ant-seg ant-seg-5" />
              <div className="ant-seg ant-seg-4" />
              <div className="ant-seg ant-seg-3" />
              <div className="ant-seg ant-seg-2" />
              <div className="ant-seg ant-seg-1" />
              <div className="antenna-tip" />
            </div>
            <div className="antenna-mount" />
            <div className="top-deck">
              <div className="knob-base knob-vol">
                <div className="knob-label">VOL</div>
                <div className="knob-cap" />
              </div>
              <div className="knob-base knob-ch">
                <div className="knob-label">CH 11</div>
                <div className="knob-cap" />
              </div>
            </div>
            <div className="ptt-button" />
            <div className="chassis">
              <div className="screw screw-tl" />
              <div className="screw screw-tr" />
              <div className="screw screw-bl" />
              <div className="screw screw-br" />
              <div className="grip-rib grip-l" />
              <div className="grip-rib grip-r" />
              <div className="meter-bezel">
                <div className="meter-screen">
                  <svg viewBox="0 0 180 76" className="meter-svg">
                    <path d="M 22 66 A 68 68 0 0 1 158 66" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
                    <path d="M 22 66 A 68 68 0 0 1 56 17" fill="none" stroke="rgba(239,68,68,0.78)" strokeWidth="4" />
                    <path d="M 56 17 A 68 68 0 0 1 118 10" fill="none" stroke="rgba(245,158,11,0.78)" strokeWidth="4" />
                    <path d="M 118 10 A 68 68 0 0 1 158 66" fill="none" stroke="rgba(34,197,94,0.85)" strokeWidth="4" />
                    <g className="needle">
                      <line x1="90" y1="76" x2="90" y2="14" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
                      <circle cx="90" cy="76" r="6" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.5" />
                    </g>
                  </svg>
                </div>
              </div>
              <div className="led-bar">
                <div className="led-seg on-green" />
                <div className="led-seg on-green" />
                <div className="led-seg on-yellow" />
                <div className="led-seg on-orange" />
                <div className="led-seg on-green" />
              </div>
              <div className="tx-row">
                <div className="tx-group">
                  <div className="tx-led rx-blink" />
                  <span className="tx-label">RX</span>
                </div>
                <span className="ext-readout">EXT 100%</span>
              </div>
              <div className="speaker-grille" />
              <div className="brand-plate">
                <div className="brand-title">REALISTIC · TRC-214</div>
                <div className="brand-sub">SUPERCOM 3-CH TRANSCEIVER</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Intro dialogue — bottom of the screen, clear of the keypad in the bg image */}
      {!isQuiz && activeLine && (
        <div className="door-subtitle" aria-live="polite">
          <div className={`door-sub-line from-${activeLine.kind}`}>
            {activeLine.kind === 'unknown' && (
              <span className="door-sub-label">[UNKNOWN]</span>
            )}
            {activeLine.kind === 'you' && (
              <span className="door-sub-label">[{username}]</span>
            )}
            <span className="door-sub-text">{activeLine.text}</span>
          </div>
        </div>
      )}

      {!isQuiz && introDone && (
        <div className="door-subtitle" aria-live="polite">
          <div className="door-sub-line status">
            <span className="door-sub-text">OVERRIDE ACCEPTED — INITIALIZING TERMINAL...</span>
          </div>
        </div>
      )}

      {/* Digital security terminal */}
      {isQuiz && (
        <section className="terminal-overlay" aria-label="Security Access Terminal">
          <div className="terminal-bezel" key={question.id}>
            <div className="terminal-screen">
              <header className="term-header">
                <div className="term-id">
                  <span className="term-dot" />
                  HAWKINS NATIONAL LABORATORY // SECURITY ACCESS
                </div>
                <div className="term-status">
                  {urgent ? 'TIME CRITICAL' : 'LOCKED // OVERRIDE IN PROGRESS'}
                </div>
              </header>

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
      )}

      <div className="door-blackout" aria-hidden="true" />
    </div>
  );
}