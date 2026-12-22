import { useEffect, useRef, useState } from 'react';
import { AlphabetWall } from '../components/AlphabetWall';
import { apiJoin, setToken } from '../api/client';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

// Slow eerie surge sequence: [targetOpacity, durationMs, easing]
const EERIE_SEQUENCE = [
  [0.16, 320, 'ease-in-out'],
  [0.25, 160, 'ease-in'],
  [0.05, 180, 'ease-out'],
  [0.21, 280, 'ease-in-out'],
  [0.09, 140, 'ease-in-out'],
  [0.29, 110, 'ease-out'],
  [0.03, 150, 'ease-in'],
  [0.22, 240, 'ease-in-out'],
  [0.31, 80,  'ease-out'],
  [0.04, 90,  'ease-in'],
  [0.26, 110, 'ease-out'],
  [0.00, 240, 'ease-in-out'],
];

const SURGE_MS = EERIE_SEQUENCE.reduce((s, [, d]) => s + d, 0);

export function JoinScreen({ onJoin }) {
  const wallRef = useRef(null);
  const surgeRef = useRef(null);
  const runIdRef = useRef(0);

  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [collegeCode, setCollegeCode] = useState('');
  const [storming, setStorming] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => wallRef.current?.flashWord('HAWKINS'), 1400);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('blackout', blackout);
    return () => document.body.classList.remove('blackout');
  }, [blackout]);

  useEffect(() => () => { runIdRef.current++; }, []);

  const startWarmFlicker = async (durationScale = 1) => {
    const el = surgeRef.current;
    if (!el) return;
    const myRun = ++runIdRef.current;

    for (const [targetOp, baseDur, easing] of EERIE_SEQUENCE) {
      if (runIdRef.current !== myRun) return;
      const jitterOp = targetOp * (0.9 + Math.random() * 0.2);
      const jitterDur = Math.round(baseDur * durationScale * (0.9 + Math.random() * 0.2));
      el.style.transition = `opacity ${jitterDur}ms ${easing}`;
      el.style.opacity = Math.min(0.36, jitterOp).toFixed(2);
      await wait(jitterDur);
    }

    if (runIdRef.current === myRun) {
      el.style.transition = 'opacity 180ms ease-in';
      el.style.opacity = '0';
    }
  };

  const resetWarmSurge = () => {
    runIdRef.current++;
    const el = surgeRef.current;
    if (el) {
      el.style.transition = 'opacity 120ms ease-out';
      el.style.opacity = '0';
    }
  };

  const next = () => {
    setError('');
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
    setError('');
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
    setError('');
    setStatus('CONNECTING...');

    // 1) Ask the server FIRST — a duplicate name should fail before any animation
    let result;
    try {
      result = await apiJoin(username.trim(), collegeCode.trim());
    } catch (err) {
      setStorming(false);
      setStatus('');
      if (err.code === 409) setError('That name is already taken. Pick a different name.');
      else if (err.error === 'invalid_username') setError('Name looks invalid.');
      else if (err.error === 'invalid_college_code') setError('College code looks invalid.');
      else setError('Cannot reach Hawkins Lab. Is the server running?');
      return;
    }

    // 2) Save the token immediately — if the tab closes mid-animation,
    //    refreshing resumes instead of hitting "duplicate username".
    setToken(result.token);

    // 3) Play the surge + storm, then hand off to App
    setStatus('OPENING CHANNEL...');
    wallRef.current?.startStorm(SURGE_MS);
    const flickerPromise = startWarmFlicker();
    await Promise.all([flickerPromise, wait(SURGE_MS)]);

    resetWarmSurge();
    wallRef.current?.clearAll();
    setBlackout(true);
    setStatus('...');
    await wait(240);

    onJoin(result);
  };

  return (
    <>
      <AlphabetWall ref={wallRef} />
      <div className="vignette" aria-hidden="true" />
      <div ref={surgeRef} className="warm-surge" aria-hidden="true" />

      <main className={`panel ${storming ? 'storm' : ''}`} aria-live="polite">
        <header className="sidebar-head">
          <div className="lab-tag">
            <span className="lab-dot" />
            Hawkins National Laboratory
          </div>
          <div className="lab-sub">Dept. of Energy · Subject Intake</div>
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
              {error && <p className="form-error">{error}</p>}
            </>
          )}
        </section>

        <footer className="sidebar-foot">
          <p className="protocol-note">
            The wall is listening. Every letter typed lights a bulb.
          </p>
          <div className="footer-row">
            <span>3 Levels · 40 Min · 1 Attempt</span>
            <span className={`signal-tag ${storming ? 'alert' : ''}`}>
              {storming ? 'Signal Breach' : 'Signal Stable'}
            </span>
          </div>
        </footer>
      </main>
    </>
  );
}