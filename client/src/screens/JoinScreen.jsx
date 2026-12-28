import { useEffect, useRef, useState } from 'react';
import { AlphabetWall } from '../components/AlphabetWall';
import { apiDemoJoin, apiJoin, apiRejoin, getToken, setToken } from '../api/client';

export function JoinScreen({ onJoin, demo = false }) {
  const wallRef = useRef(null);

  const [mode, setMode] = useState('join'); // 'join' | 'rejoin'
  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [collegeCode, setCollegeCode] = useState('');
  const [pin, setPin] = useState('');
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
    const cleanPin = pin.trim();
    let result;
    try {
      if (mode === 'rejoin') {
        result = await apiRejoin(username.trim(), collegeCode.trim(), {
          pin: cleanPin || undefined,
          previousToken: getToken() || undefined,
        });
      } else if (demo) {
        result = await apiDemoJoin(username.trim(), collegeCode.trim());
      } else {
        result = await apiJoin(username.trim(), collegeCode.trim(), cleanPin || undefined);
      }
    } catch (err) {
      setBusy(false);
      const map = {
        unknown_participant: 'No session found for that name. Check the spelling, or join as a new participant.',
        identity_mismatch: "That name and college code don't match an enrolled session.",
        duplicate_login: 'That session is live on another device. Close it or wait 45 seconds — or ask an admin for Emergency Unlock.',
        invalid_pin: 'Incorrect Recovery PIN. Ask an admin for Emergency Unlock if you forgot it.',
        invalid_pin_format: 'Recovery PIN must be 4 to 8 digits.',
        reserved_username: '"DEMO-" is reserved — pick another name.',
        invalid_username: 'Name looks invalid.',
        invalid_college_code: 'College code looks invalid.',
        network_error: 'Cannot reach Hawkins Lab. Is the server running?',
      };
      if (err.code === 409 && mode !== 'rejoin') {
        setError('That name is already taken. Pick a different name.');
      } else {
        setError(map[err.error] || map[err.message] || 'Access denied — try again.');
      }
      return;
    }
    setToken(result.token);
    onJoin(result);
  };

  const switchMode = (next) => {
    setMode(next);
    setStep(0);
    setError('');
    setPin('');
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
          <div className="lab-sub">
            {demo
              ? 'Dept. of Energy · Free Demo Access'
              : mode === 'rejoin'
                ? 'Dept. of Energy · Session Recovery'
                : 'Dept. of Energy · Subject Intake'}
          </div>
        </header>

        <section className="sidebar-body">
          {step === 0 && (
            <>
              <div className="step-meta"><span>01 / 03</span><span>Subject Intake</span></div>
              <div className="question">
                {mode === 'rejoin'
                  ? 'Which subject are you recovering?'
                  : demo
                    ? "What should we call you? (Demo)"
                    : "What's your name?"}
              </div>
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
              <div className="step-meta">
                <span>03 / 03</span>
                <span>{mode === 'rejoin' ? 'Session Recovery' : 'Final Check'}</span>
              </div>
              <div className="question">
                {mode === 'rejoin' ? 'Recover your session' : 'Are you ready?'}
              </div>
              <div className="summary">
                <div>NAME: <strong>{username}</strong></div>
                <div>COLLEGE: <strong>{collegeCode}</strong></div>
              </div>

              {!demo && (
                <>
                  <label className="code-field-label" htmlFor="recovery-pin">
                    {mode === 'rejoin'
                      ? 'Recovery PIN (if you set one)'
                      : 'Recovery PIN (optional · 4-8 digits)'}
                  </label>
                  <input
                    id="recovery-pin"
                    className="code-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={pin}
                    onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    autoComplete="off"
                  />
                </>
              )}

              <div className="actions">
                <button className="btn" onClick={submit} disabled={busy}>
                  {busy
                    ? 'CONNECTING...'
                    : mode === 'rejoin'
                      ? 'Rejoin & Resume'
                      : demo
                        ? 'Start Free Demo'
                        : 'Enter the Upside Down'}
                </button>
                <button className="link-btn" onClick={back} disabled={busy}>Edit</button>
              </div>
              {error && <p className="form-error">{error}</p>}
            </>
          )}
        </section>

        <footer className="sidebar-foot">
          <div className="footer-row">
            <span>
              {mode === 'rejoin'
                ? 'Crashed or switched device? Resume here'
                : demo
                  ? 'Free Demo · No scores recorded'
                  : '3 Levels · 40 Min · 1 Attempt'}
            </span>
            <span className="signal-tag">
              {mode === 'rejoin' ? 'Recovery' : demo ? 'Demo Mode' : 'Signal Stable'}
            </span>
          </div>
          <div className="footer-row" style={{ marginTop: 8 }}>
            {mode === 'rejoin' ? (
              <button className="link-btn" onClick={() => switchMode('join')}>
                ← Join as a new participant
              </button>
            ) : (
              <>
                {!demo && (
                  <button className="link-btn" onClick={() => switchMode('rejoin')}>
                    Recover my session →
                  </button>
                )}
                <a className="link-btn" href={demo ? '/' : '/demo'}>
                  {demo ? 'Join the live event →' : 'Try the free demo →'}
                </a>
              </>
            )}
          </div>
        </footer>
      </main>
    </>
  );
}