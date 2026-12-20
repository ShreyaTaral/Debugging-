import { useEffect, useRef, useState } from 'react';
import { AlphabetWall } from '../components/AlphabetWall';

const wait = (ms) => new Promise(res => setTimeout(res, ms));
const STEPS = ['Name', 'College', 'Confirm'];

export function JoinScreen({ onJoin }) {
  const wallRef = useRef(null);
  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [collegeCode, setCollegeCode] = useState('');
  const [storming, setStorming] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const t = setTimeout(() => wallRef.current?.flashWord('HAWKINS'), 1400);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('blackout', blackout);
    return () => document.body.classList.remove('blackout');
  }, [blackout]);

  const next = () => {
    if (step === 0) {
      const v = username.trim();
      if (!v) return;
      setUsername(v);
      setStep(1);
    } else if (step === 1) {
      const v = collegeCode.trim();
      if (!v) return;
      setCollegeCode(v);
      setStep(2);
    }
  };

  const back = () => {
    if (step === 1) setStep(0);
    else if (step === 2) setStep(1);
  };

  const onKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (step === 2) submit();
    else next();
  };

  const submit = async () => {
    if (storming) return;
    setStorming(true);
    setStatus('CONNECTING...');

    await wait(550);
    await wallRef.current?.startStorm(2300);

    wallRef.current?.clearAll();
    setBlackout(true);
    setStorming(false);
    setStatus('...');

    await wait(450);

    setBlackout(false);
    setStatus('SIGNAL LOCKED');
    await wallRef.current?.spellWord('HAWKINS', 170, 650);

    await wait(650);

    setStatus('');
    setStep(3);
    onJoin?.({ username, collegeCode });
  };

  const alertSignal = storming || blackout;

  return (
    <>
      <AlphabetWall ref={wallRef} />
      <div className="vignette" aria-hidden="true" />

      <main className={`panel ${storming ? 'storm' : ''}`} aria-live="polite">
        <header className="sidebar-head">
          <div className="lab-tag">
            <span className="lab-dot" />
            Hawkins National Laboratory
          </div>
          <div className="lab-sub">Dept. of Energy · Subject Intake</div>
          <div className="step-track">
            {STEPS.map((label, i) => (
              <div
                key={label}
                className={`step-pill ${i === Math.min(step, 2) ? 'active' : ''} ${i < step ? 'done' : ''}`}
              >
                <span className="step-num">0{i + 1}</span>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </header>

        <section className="sidebar-body">
          {step === 0 && (
            <>
              <div className="step-meta"><span>01 / 03</span><span>Subject Intake</span></div>
              <div className="question">What's your name?</div>
              <input
                className="answer-input"
                type="text"
                maxLength={24}
                placeholder="Type here..."
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={username}
                onChange={e => setUsername(e.target.value)}
                onKeyDown={onKeyDown}
              />
              <div className="actions">
                <button className="btn" onClick={next}>Next</button>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="step-meta"><span>02 / 03</span><span>College Code</span></div>
              <div className="question">What's your CC code?</div>
              <input
                className="answer-input"
                type="text"
                maxLength={12}
                placeholder="e.g. CC-01"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={collegeCode}
                onChange={e => setCollegeCode(e.target.value)}
                onKeyDown={onKeyDown}
              />
              <div className="actions">
                <button className="btn" onClick={next}>Next</button>
                <button className="link-btn" onClick={back}>Back</button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="step-meta"><span>03 / 03</span><span>Final Check</span></div>
              <div className="question">Are you ready?</div>
              <div className="summary">
                <div>NAME: <strong>{username}</strong></div>
                <div>COLLEGE: <strong>{collegeCode}</strong></div>
              </div>
              <div className="actions">
                <button className="btn" onClick={submit} disabled={storming}>
                  {status || 'Enter the Upside Down'}
                </button>
                <button className="link-btn" onClick={back} disabled={storming}>Edit</button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="step-meta"><span>SIGNAL LOCKED</span><span>Hawkins Lab</span></div>
              <div className="question">You're in.</div>
              <div className="summary">
                <div>SUBJECT: <strong>{username}</strong></div>
                <div>COLLEGE: <strong>{collegeCode}</strong></div>
                <div>NEXT: <strong>Level 1 — Hawkins</strong></div>
              </div>
            </>
          )}
        </section>

        <footer className="sidebar-foot">
          <p className="protocol-note">
            The wall is listening. Every letter typed lights a bulb.
          </p>
          <div className="footer-row">
            <span>3 Levels · 40 Min · 1 Attempt</span>
            <span className={`signal-tag ${alertSignal ? 'alert' : ''}`}>
              {alertSignal ? 'Signal Breach' : 'Signal Stable'}
            </span>
          </div>
        </footer>
      </main>
    </>
  );
}