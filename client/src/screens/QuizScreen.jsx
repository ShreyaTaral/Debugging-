import { useEffect, useRef, useState } from 'react';
import { TimerHud } from '../components/TimerHud';
import { McqCard } from '../components/McqCard';
import { useQuestionTimer } from '../hooks/useQuestionTimer';

export function QuizScreen({ state, active, onSubmit }) {
  const {
    question,
    questionIndex,
    questionTotal,
    timeLimitSec,
    deadline,
    remainingMs: serverRemainingMs,
    levelLabel,
    levelName,
  } = state;

  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const selectedRef = useRef(null);
  const lockedRef = useRef(false);
  const lastQidRef = useRef(null);

  // New question from the server → reset selection synchronously (no flash)
  const qid = question?.id ?? null;
  if (qid !== lastQidRef.current) {
    lastQidRef.current = qid;
    selectedRef.current = null;
    lockedRef.current = false;
    if (selected !== null) setSelected(null);
    if (busy) setBusy(false);
  }

  const commit = async (choice) => {
    if (lockedRef.current || !active || busy || !question) return;
    lockedRef.current = true;
    setBusy(true);
    try {
      await onSubmit(question.id, choice);
      // parent updates state → new question.id → reset above runs on next render
    } catch {
      // network hiccup — unlock so the student can try again
      lockedRef.current = false;
    } finally {
      setBusy(false);
    }
  };

  const remainingMs = useQuestionTimer(
    active ? deadline : null,
    () => commit(selectedRef.current),
    serverRemainingMs
  );

  const displayMs = active && deadline ? remainingMs : timeLimitSec * 1000;
  const secLeft = Math.ceil(displayMs / 1000);
  const urgent = active && secLeft <= 5;

  const handleSelect = (i) => {
    if (!active || lockedRef.current || busy) return;
    setSelected(i);
    selectedRef.current = i;
  };

  useEffect(() => {
    if (!active || !question) return;
    const onKey = (e) => {
      if (e.key !== 'Enter') return;
      if (selectedRef.current === null || lockedRef.current) return;
      e.preventDefault();
      commit(selectedRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, qid, busy]);

  if (!question) return null;

  return (
    <>
      <div className="quiz-stage" aria-hidden="true" />

      <aside className="panel quiz-side">
        <header className="sidebar-head">
          <div className="lab-tag">
            <span className="lab-dot" />
            Hawkins National Laboratory
          </div>
          <div className="lab-sub">{levelLabel} · {levelName}</div>
        </header>

        <section className="sidebar-body">
          <TimerHud remainingMs={displayMs} />
          <div className="q-progress-label">
            Question {questionIndex + 1} / {questionTotal}
          </div>
          <div className="progress-dots" aria-hidden="true">
            {Array.from({ length: questionTotal }).map((_, i) => (
              <span
                key={i}
                className={`dot ${i < questionIndex ? 'done' : ''} ${i === questionIndex ? 'active' : ''}`}
              />
            ))}
          </div>
        </section>

        <footer className="sidebar-foot">
          <div className="footer-row">
            <span>Auto-submit on 0</span>
            <span className={`signal-tag ${urgent ? 'alert' : ''}`}>
              {urgent ? 'Time Critical' : 'Signal Stable'}
            </span>
          </div>
        </footer>
      </aside>

      <main className="quiz-main">
        <McqCard
          key={question.id}
          question={question}
          selected={selected}
          onSelect={handleSelect}
          onLock={() => commit(selectedRef.current)}
          index={questionIndex}
          total={questionTotal}
        />
      </main>
    </>
  );
}