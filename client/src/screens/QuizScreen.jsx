import { useEffect, useRef, useState } from 'react';
import { TimerHud } from '../components/TimerHud';
import { McqCard } from '../components/McqCard';
import { useQuestionTimer } from '../hooks/useQuestionTimer';

export function QuizScreen({ questions, timeLimitSec = 30, active, onComplete }) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [deadline, setDeadline] = useState(null);

  const selectedRef = useRef(null);
  const lockedRef = useRef(false);

  useEffect(() => {
    if (active && deadline === null) {
      setDeadline(Date.now() + timeLimitSec * 1000);
    }
  }, [active, deadline, timeLimitSec]);

  useEffect(() => {
    lockedRef.current = false;
    selectedRef.current = null;
  }, [index]);

  const handleSelect = (i) => {
    if (lockedRef.current) return;
    setSelected(i);
    selectedRef.current = i;
  };

  const commit = (choice) => {
    if (lockedRef.current || !active) return;
    lockedRef.current = true;

    const q = questions[index];
    const nextAnswers = [...answers, { questionId: q.id, selected: choice }];
    setAnswers(nextAnswers);

    if (index + 1 >= questions.length) {
      onComplete?.(nextAnswers);
      return;
    }

    setIndex(i => i + 1);
    setSelected(null);
    selectedRef.current = null;
    setDeadline(Date.now() + timeLimitSec * 1000);
  };

  const remainingMs = useQuestionTimer(active ? deadline : null, () =>
    commit(selectedRef.current)
  );

  const displayMs = active ? remainingMs : timeLimitSec * 1000;
  const secLeft = Math.ceil(displayMs / 1000);
  const urgent = active && secLeft <= 5;
  const question = questions[index];

  useEffect(() => {
    if (!active) return;
    const onKey = (e) => {
      if (e.key !== 'Enter') return;
      if (selectedRef.current === null || lockedRef.current) return;
      e.preventDefault();
      commit(selectedRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, index, answers]);

  return (
    <>
      <div className="quiz-stage" aria-hidden="true" />

      <aside className="panel quiz-side">
        <header className="sidebar-head">
          <div className="lab-tag">
            <span className="lab-dot" />
            Hawkins National Laboratory
          </div>
          <div className="lab-sub">Level 1 · Hawkins</div>
        </header>

        <section className="sidebar-body">
          <TimerHud remainingMs={displayMs} />
          <div className="q-progress-label">
            Question {index + 1} / {questions.length}
          </div>
          <div className="progress-dots" aria-hidden="true">
            {questions.map((q, i) => (
              <span
                key={q.id}
                className={`dot ${i < answers.length ? 'done' : ''} ${i === index ? 'active' : ''}`}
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
          index={index}
          total={questions.length}
        />
      </main>
    </>
  );
}