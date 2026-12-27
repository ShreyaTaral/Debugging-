import { useEffect, useRef, useState } from 'react';
import { SporeOverlay } from '../components/SporeOverlay';

function CenterWalkie({ speaking = null }) {
  return (
    <div className={`walkie-cutscene ending-center ${speaking ? `speaking-${speaking}` : ''}`} aria-hidden="true">
      <div className="walkie-stage">
        <div className="walkie-rig">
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
                <div className={`tx-led ${speaking === 'you' ? 'tx-on' : 'rx-blink'}`} />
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
  );
}

export function EndingScene({ username = 'subject', onDone }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [phase, setPhase] = useState('gate'); // 'gate' | 'wake' | 'invigilator'
  const [sub, setSub] = useState({
    speaker: 'unknown',
    label: '[UNKNOWN]',
    text: '[SIGNAL CLOSED — STATIC]',
  });
  const [subFading, setSubFading] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    const sleep = (ms) =>
      new Promise((res) => {
        const id = setTimeout(() => res(), ms);
        timers.push(id);
      });

    const say = async (speaker, label, text, holdMs = 2500) => {
      if (cancelled) return;
      setSubFading(true);
      await sleep(260);
      if (cancelled) return;
      setSub({ speaker, label, text });
      setSubFading(false);
      await sleep(holdMs);
    };

    (async () => {
      await sleep(600);

      // --- Gate closed / centered walkie ---
      await say('unknown', '[UNKNOWN]', `The gate... it's sealed. You did it, ${username}. Over.`, 2800);
      await say('unknown', '[UNKNOWN]', 'Hawkins is quiet. The lab is quiet. Over and out.', 2600);
      await say(
        'unknown',
        '[UNKNOWN — DISTORTED]',
        `${username}...? ${username}, can you hear me? Time... running out...`,
        2500
      );

      if (cancelled) return;
      setPhase('wake');
      await sleep(400);

      // --- Wake / blurry desk / invigilator voice (eyes opening) ---
      await say('invigilator', '[INVIGILATOR]', `Hey. ${username}. Time's up. Wake up.`, 2800);
      await say('invigilator', '[INVIGILATOR]', 'Exam is over. Hand in your paper.', 2700);
      await say('invigilator', '[INVIGILATOR]', 'Did you hear me? Pen down. Now.', 2500);

      if (cancelled) return;
      setPhase('invigilator');
      await sleep(400);

      // --- Looking at invigilator, murmuring to self ---
      await say('invigilator', '[INVIGILATOR]', 'Are you alright? You were out cold.', 2600);
      await say('you', `[${username}]`, "I... yeah. I'm up.", 2000);
      await say(
        'you',
        `[${username}]`,
        "I really shouldn't have binge-watched Stranger Things in 3 days...",
        3400
      );
      await say('invigilator', '[INVIGILATOR]', 'Ten minutes left. Finish the paper.', 2600);
      await say('you', `[${username}]`, 'Right. Sorry.', 1600);

      if (cancelled) return;
      setExiting(true);
      await sleep(950);
      if (cancelled) return;
      onDoneRef.current?.();
    })();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  return (
    <div className={`ending-scene phase-${phase}`}>
      <div className="ending-bg bg-gate" aria-hidden="true">
        <img
          src="/assets/gate-closed.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/assets/gate-room.jpg';
          }}
        />
      </div>

      <div className="ending-bg bg-desk" aria-hidden="true">
        <img
          src="/assets/exam-desk.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/assets/gate-closed.jpg';
          }}
        />
      </div>

      <div className="ending-bg bg-invigilator" aria-hidden="true">
        <img
          src="/assets/invigilator.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/assets/exam-desk.jpg';
          }}
        />
      </div>

      <div className="ending-vignette" aria-hidden="true" />
      <div className="ending-grain" aria-hidden="true" />

      {phase === 'gate' && <SporeOverlay variant="heavy" />}
      {phase === 'gate' && <CenterWalkie speaking={sub.speaker} />}

      {phase === 'wake' && (
        <div className="eye-overlay" aria-hidden="true">
          <div className="eye-iris" />
          <div className="eye-blur-vignette" />
        </div>
      )}

      <div className={`ending-subtitle ${subFading ? 'fading' : ''}`} aria-live="polite">
        <div className={`ending-sub-line from-${sub.speaker}`}>
          <span className="ending-sub-label">{sub.label}</span>
          <span className="ending-sub-text">{sub.text}</span>
        </div>
      </div>

      <div className={`cutscene-fade ${exiting ? 'go' : ''}`} aria-hidden="true" />
    </div>
  );
}