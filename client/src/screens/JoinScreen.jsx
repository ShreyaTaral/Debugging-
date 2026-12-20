import { useEffect, useRef, useState } from 'react';
import { AlphabetWall } from '../components/AlphabetWall';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

export function JoinScreen({ onJoin }) {
  const wallRef = useRef(null);
  const surgeRef = useRef(null);
  const flickerTimer = useRef(null);
  const flickerRunning = useRef(false);

  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [collegeCode, setCollegeCode] = useState('');
  const [storming, setStorming] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [surge, setSurge] = useState(false);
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
    flickerRunning.current = false;
    clearTimeout(flickerTimer.current);
  }, []);

  const startWarmFlicker = (duration = 1150) => {
    flickerRunning.current = true;
    setSurge(true);
    const endAt = performance.now() + duration;

    const tick = () => {
      const el = surgeRef.current;
      if (!flickerRunning.current || !el) return;
      if (performance.now() >= endAt) {
        el.style.opacity = '0';
        return;
      }
      const op = Math.random() < 0.6
        ? 0.5 + Math.random() * 0.5
        : Math.random() * 0.22;
      el.style.opacity = op.toFixed(2);
      flickerTimer.current = setTimeout(tick, 40 + Math.random() * 140);
    };
    tick();
  };

  const stopWarmFlicker = () => {
    flickerRunning.current = false;
    clearTimeout(flickerTimer.current);
    if (surgeRef.current) surgeRef.current.style.opacity = '0';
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
    wallRef.current?.startStorm(1150);
    startWarmFlicker(1150);
    await wait(1150);

    stopWarmFlicker();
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
      {surge && <div ref={surgeRef} className="warm-surge" aria-hidden="true" />}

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