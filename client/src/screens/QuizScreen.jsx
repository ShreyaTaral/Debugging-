import { useEffect, useRef, useState } from 'react';
import { TimerHud } from '../components/TimerHud';
import { McqCard } from '../components/McqCard';
import { ShortCodeCard } from '../components/ShortCodeCard';
import { LongCodeCard } from '../components/LongCodeCard';
import { useQuestionTimer } from '../hooks/useQuestionTimer';

function initialSelectedFor(question) {
  if (!question) return null;
  if (question.type === 'longcode') return question.buggyCode || '';
  if (question.type === 'shortcode') return '';
  return null;
}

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

  const [selected, setSelected] = useState(() => initialSelectedFor(question));
  const [busy, setBusy] = useState(false);
  const selectedRef = useRef(initialSelectedFor(question));
  const lockedRef = useRef(false);
  const lastQidRef = useRef(question?.id ?? null);

  const qid = question?.id ?? null;
  if (qid !== lastQidRef.current) {
    lastQidRef.current = qid;
    const init = initialSelectedFor(question);
    selectedRef.current = init;
    lockedRef.current = false;
    setSelected(init);
    setBusy(false);
  }

  const canLock = (() => {
    if (!question) return false;
    if (question.type === 'mcq') return selectedRef.current !== null;
    return typeof selectedRef.current === 'string' && selectedRef.current.trim().length > 0;
  })();

  const commit = async (choice) => {
    if (lockedRef.current || !active || busy || !question) return;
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
    active ? deadline : null,
    () => commit(selectedRef.current),
    serverRemainingMs
  );

  const displayMs = active && deadline ? remainingMs : timeLimitSec * 1000;
  const secLeft = Math.ceil(displayMs / 1000);
  const urgent = active && secLeft <= 5;

  const handleChange = (val) => {
    if (!active || lockedRef.current || busy) return;
    selectedRef.current = val;
    setSelected(val);
  };

  useEffect(() => {
    if (!active || !question) return;
    const onKey = (e) => {
      if (e.key !== 'Enter') return;
      // For longcode, Enter inserts newline — require Ctrl/Cmd+Enter
      if (question.type === 'longcode' && !(e.ctrlKey || e.metaKey)) return;
      if (!canLock || lockedRef.current) return;
      e.preventDefault();
      commit(selectedRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, qid, busy, canLock]);

  if (!question) return null;

  const cardProps = {
    question,
    index: questionIndex,
    total: questionTotal,
    onLock: () => commit(selectedRef.current),
    busy,
  };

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
        {question.type === 'mcq' && (
          <McqCard
            key={question.id}
            {...cardProps}
            selected={selected}
            onSelect={handleChange}
          />
        )}
        {question.type === 'shortcode' && (
          <ShortCodeCard
            key={question.id}
            {...cardProps}
            value={selected}
            onChange={handleChange}
          />
        )}
        {question.type === 'longcode' && (
          <LongCodeCard
            key={question.id}
            {...cardProps}
            value={selected}
            onChange={handleChange}
          />
        )}
      </main>
    </>
  );
}