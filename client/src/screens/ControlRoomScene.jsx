import { useEffect, useRef, useState } from 'react';
import { DockedWalkie } from '../components/DockedWalkie';

export function ControlRoomScene({ username = 'subject', onDone }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [stage, setStage] = useState('enter'); // 'enter' | 'flash' | 'demo'
  const [lineIdx, setLineIdx] = useState(-1);

  const enterLines = [
    { kind: 'unknown', text: 'Control room reached. Left door leads to the gate. Right door must stay sealed. Over.', ms: 3100 },
    { kind: 'unknown', text: 'Lock them down from the main console before — wait. Over.', ms: 2200 },
  ];

  const demoLines = [
    { kind: 'unknown', text: "Movement behind the glass! It's a Demogorgon! Over.", ms: 2600 },
    { kind: 'unknown', text: "It's coming straight for the control room! If it gets in, the gate stays open! Over.", ms: 3100 },
    { kind: 'you', text: 'What do I do?! Over.', ms: 1900 },
    { kind: 'unknown', text: 'Use the console! Solve the override sequence on the PC to seal the door! Over.', ms: 3100 },
    { kind: 'you', text: 'Copy. Locking it down. Over.', ms: 2100 },
  ];

  const activeLines = stage === 'enter' ? enterLines : stage === 'demo' ? demoLines : [];
  const activeLine = lineIdx >= 0 && lineIdx < activeLines.length ? activeLines[lineIdx] : null;

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    let acc = 900;

    if (stage === 'enter') {
      setLineIdx(-1);
      enterLines.forEach((line, i) => {
        timers.push(
          setTimeout(() => {
            if (!cancelled) setLineIdx(i);
          }, acc)
        );
        acc += line.ms;
      });
      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          setLineIdx(-1);
          setStage('flash');
          timers.push(
            setTimeout(() => {
              if (!cancelled) setStage('demo');
            }, 800)
          );
        }, acc + 200)
      );
    } else if (stage === 'demo') {
      acc = 600;
      setLineIdx(-1);
      demoLines.forEach((line, i) => {
        timers.push(
          setTimeout(() => {
            if (!cancelled) setLineIdx(i);
          }, acc)
        );
        acc += line.ms;
      });
      timers.push(
        setTimeout(() => {
          if (!cancelled) onDoneRef.current?.();
        }, acc + 300)
      );
    }

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const bgImg =
    stage === 'enter'
      ? '/assets/control-room-1.jpg'
      : '/assets/control-room-2.jpg';

  return (
    <div className={`control-room-scene ${stage === 'flash' ? 'flashing' : ''}`}>
      <div className="cr-bg" aria-hidden="true">
        <img src={bgImg} alt="" />
      </div>
      <div className="cr-vignette" aria-hidden="true" />
      <div className="cr-grain" aria-hidden="true" />

      <DockedWalkie speaking={activeLine ? activeLine.kind : null} />

      {activeLine && stage !== 'flash' && (
        <div className="cr-dialogue" aria-live="polite">
          <div className={`door-sub-line from-${activeLine.kind}`}>
            {activeLine.kind === 'unknown' && <span className="door-sub-label">[UNKNOWN]</span>}
            {activeLine.kind === 'you' && <span className="door-sub-label">[{username}]</span>}
            <span className="door-sub-text">{activeLine.text}</span>
          </div>
        </div>
      )}

      {stage === 'flash' && <div className="cr-flash-overlay" aria-hidden="true" />}
    </div>
  );
}