import { useEffect, useRef, useState } from 'react';
import { AlphabetWall } from '../components/AlphabetWall';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

// Uneasy sequence: [targetOpacity, durationMs, easing]
// Slow swells, sudden sags, brief flares, then die-out. ~2.1s total.
const EERIE_SEQUENCE = [
  [0.16, 320, 'ease-in-out'],   // slow swell
  [0.25, 160, 'ease-in'],       // peak
  [0.05, 180, 'ease-out'],      // sudden sag
  [0.21, 280, 'ease-in-out'],   // slow rise
  [0.09, 140, 'ease-in-out'],   // waver
  [0.29, 110, 'ease-out'],      // brief flare
  [0.03, 150, 'ease-in'],       // near-black
  [0.22, 240, 'ease-in-out'],   // crawl back up
  [0.31, 80,  'ease-out'],      // double blink ON
  [0.04, 90,  'ease-in'],       // double blink OFF
  [0.26, 110, 'ease-out'],      // ON again
  [0.00, 240, 'ease-in-out'],   // die to dark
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

  useEffect(() => {
    const t = setTimeout(() => wallRef.current?.flashWord('HAWKINS'), 1400);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('blackout', blackout);
    return () => document.body.classList.remove('blackout');
  }, [blackout]);

  useEffect(() => () => {
    runIdRef.current++; // cancel any in-flight sequence
  }, []);

  // Slow eerie surge driven by CSS opacity transitions per step
  const startWarmFlicker = async (durationScale = 1) => {
    const el = surgeRef.current;
    if (!el) return;
    const myRun = ++runIdRef.current;

    for (const [targetOp, baseDur, easing] of EERIE_SEQUENCE) {
      if (runIdRef.current !== myRun) return;
      // slight organic jitter so every run feels alive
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
    await wait(260);

    setStatus('OPENING CHANNEL...');
    wallRef.current?.startStorm(SURGE_MS);
    const flickerPromise = startWarmFlicker();
    await Promise.all([flickerPromise, wait(SURGE_MS)]);

    resetWarmSurge();
    wallRef.current?.clearAll();
    setBlackout(true);
    setStatus('...');
    await wait(240);

    onJoin?.({ username, collegeCode });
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