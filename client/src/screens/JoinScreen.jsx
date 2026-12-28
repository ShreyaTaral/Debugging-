import { useEffect, useRef, useState } from 'react';
import { AlphabetWall } from '../components/AlphabetWall';
import { apiJoin, setToken } from '../api/client';

export function JoinScreen({ onJoin }) {
  const wallRef = useRef(null);

  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [collegeCode, setCollegeCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => wallRef.current?.flashWord('HAWKINS'), 1400);
    return () => clearTimeout(t);
  }, []);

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
    if (busy) return;
    setBusy(true);
    setError('');
    let result;
    try {
      result = await apiJoin(username.trim(), collegeCode.trim());
    } catch (err) {
      setBusy(false);
      if (err.code === 409) setError('That name is already taken. Pick a different name.');
      else if (err.error === 'invalid_username') setError('Name looks invalid.');
      else if (err.error === 'invalid_college_code') setError('College code looks invalid.');
      else setError('Cannot reach Hawkins Lab. Is the server running?');
      return;
    }
    setToken(result.token);
    onJoin(result);
  };

  return (
    <>
      <AlphabetWall ref={wallRef} />
      <div className="vignette" aria-hidden="true" />

      <main className="panel" aria-live="polite">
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
                <button className="btn" onClick={submit} disabled={busy}>
                  {busy ? 'CONNECTING...' : 'Enter the Upside Down'}
                </button>
                <button className="link-btn" onClick={back} disabled={busy}>Edit</button>
              </div>
              {error && <p className="form-error">{error}</p>}
            </>
          )}
        </section>

        <footer className="sidebar-foot">
          <div className="footer-row">
            <span>3 Levels · 40 Min · 1 Attempt</span>
            <span className="signal-tag">Signal Stable</span>
          </div>
        </footer>
      </main>
    </>
  );
}