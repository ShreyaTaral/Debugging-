import { useEffect, useRef, useState } from 'react';
import { DockedWalkie } from '../components/DockedWalkie';
import { SporeOverlay } from '../components/SporeOverlay';

const ENTER_LINES = [
  { kind: 'unknown', text: 'Control room reached. Left door leads to the gate. Right door must stay sealed. Over.', ms: 3100 },
  { kind: 'unknown', text: 'Lock them down from the main console before — wait. Over.', ms: 2200 },
];

const DEMO_LINES = [
  { kind: 'unknown', text: "Movement behind the glass! It's a Demogorgon! Over.", ms: 2600 },
  { kind: 'unknown', text: "It's coming straight for the control room! If it gets in, the gate stays open! Over.", ms: 3100 },
  { kind: 'you', text: 'What do I do?! Over.', ms: 1900 },
  { kind: 'unknown', text: 'Use the console! Solve the override sequence on the PC to seal the door! Over.', ms: 3100 },
  { kind: 'you', text: 'Copy. Locking it down. Over.', ms: 2100 },
];

export function ControlRoomScene({ username = 'subject', onDone }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [stage, setStage] = useState('enter'); // 'enter' | 'flicker' | 'demo'
  const [lineIdx, setLineIdx] = useState(-1);
  const [flickerOn, setFlickerOn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    const at = (ms, fn) => {
      const id = setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timers.push(id);
    };

    // 1) enter convo
    let t = 900;
    ENTER_LINES.forEach((line, i) => {
      at(t, () => setLineIdx(i));
      t += line.ms;
    });
    const enterEnd = t + 250;

    // 2) continuous cold-white flicker for 3.5s over Demogorgon image
    const FLICKER_MS = 3500;
    at(enterEnd, () => {
      setLineIdx(-1);
      setStage('flicker');
      setFlickerOn(true);
    });

    at(enterEnd + FLICKER_MS, () => {
      setFlickerOn(false);
      setStage('demo');
    });

    // 3) demo convo
    let t2 = enterEnd + FLICKER_MS + 400;
    DEMO_LINES.forEach((line, i) => {
      at(t2, () => setLineIdx(i));
      t2 += line.ms;
    });

    // 4) hand off to Chapter Two transition
    at(t2 + 350, () => onDoneRef.current?.());

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const activeLines =
    stage === 'enter' ? ENTER_LINES : stage === 'demo' ? DEMO_LINES : [];
  const activeLine =
    lineIdx >= 0 && lineIdx < activeLines.length ? activeLines[lineIdx] : null;

  const bgImg =
    stage === 'enter'
      ? '/assets/control-room-1.jpg'
      : '/assets/control-room-2.jpg';

  return (
    <div className="control-room-scene">
      <div className="cr-bg" aria-hidden="true">
        <img src={bgImg} alt="" />
      </div>
      <div className="cr-vignette" aria-hidden="true" />
      <div className="cr-grain" aria-hidden="true" />
      <SporeOverlay />

      <DockedWalkie speaking={activeLine ? activeLine.kind : null} />

      {activeLine && (
        <div className="cr-dialogue" aria-live="polite">
          <div className={`door-sub-line from-${activeLine.kind}`}>
            {activeLine.kind === 'unknown' && <span className="door-sub-label">[UNKNOWN]</span>}
            {activeLine.kind === 'you' && <span className="door-sub-label">[{username}]</span>}
            <span className="door-sub-text">{activeLine.text}</span>
          </div>
        </div>
      )}

      {flickerOn && <div className="cr-flash-overlay" aria-hidden="true" />}
    </div>
  );
}