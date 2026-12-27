import { useEffect, useRef, useState } from 'react';
import { DockedWalkie } from '../components/DockedWalkie';
import { SporeOverlay } from '../components/SporeOverlay';

export function L2OutroScene({ username = 'subject', onDone }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [lineIdx, setLineIdx] = useState(-1);
  const [exiting, setExiting] = useState(false);

  const lines = [
    { kind: 'unknown', text: `Door sealed. Good work, ${username}. Over.`, ms: 2100 },
    { kind: 'unknown', text: 'Now move — take the left door. It leads to the gate chamber. Over.', ms: 2700 },
    { kind: 'unknown', text: 'The gate is tearing open. You need to run the shutdown program on the console there. Over.', ms: 3200 },
    { kind: 'unknown', text: 'Hard code. Two sequences. Ten minutes each. Over.', ms: 2300 },
    { kind: 'you', text: 'Copy. Heading for the gate chamber. Over.', ms: 2000 },
  ];

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    let acc = 900;

    lines.forEach((line, i) => {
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
        setExiting(true);
        timers.push(
          setTimeout(() => {
            if (!cancelled) onDoneRef.current?.();
          }, 950)
        );
      }, acc + 250)
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const activeLine = lineIdx >= 0 && lineIdx < lines.length ? lines[lineIdx] : null;

  return (
    <div className="l2-outro-scene">
      <div className="l2-outro-bg" aria-hidden="true">
        <img
          src="/assets/control-room-3.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/assets/control-room-2.jpg';
          }}
        />
      </div>
      <div className="l2-outro-vignette" aria-hidden="true" />
      <div className="l2-outro-grain" aria-hidden="true" />
      <SporeOverlay />

      <DockedWalkie speaking={activeLine ? activeLine.kind : null} />

      {activeLine && (
        <div className="l2-outro-dialogue" aria-live="polite">
          <div className={`door-sub-line from-${activeLine.kind}`}>
            {activeLine.kind === 'unknown' && <span className="door-sub-label">[UNKNOWN]</span>}
            {activeLine.kind === 'you' && <span className="door-sub-label">[{username}]</span>}
            <span className="door-sub-text">{activeLine.text}</span>
          </div>
        </div>
      )}

      <div className={`cutscene-fade ${exiting ? 'go' : ''}`} aria-hidden="true" />
    </div>
  );
}