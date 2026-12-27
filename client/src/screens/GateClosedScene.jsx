import { useEffect, useRef, useState } from 'react';
import { DockedWalkie } from '../components/DockedWalkie';

export function GateClosedScene({ username = 'subject', onDone }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [lineIdx, setLineIdx] = useState(-1);
  const [exiting, setExiting] = useState(false);

  const lines = [
    { kind: 'unknown', text: `The gate... it's sealed. You did it, ${username}. Over.`, ms: 2600 },
    { kind: 'unknown', text: 'Hawkins is safe. For now. Over and out.', ms: 2200 },
  ];

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    let acc = 800;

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
      }, acc + 300)
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const activeLine = lineIdx >= 0 && lineIdx < lines.length ? lines[lineIdx] : null;

  return (
    <div className="gate-closed-scene">
      <div className="gc-bg" aria-hidden="true">
        <img
          src="/assets/gate-closed.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/assets/gate-room.jpg';
          }}
        />
      </div>
      <div className="gc-vignette" aria-hidden="true" />
      <div className="gc-grain" aria-hidden="true" />

      <DockedWalkie speaking={activeLine ? activeLine.kind : null} />

      {activeLine && (
        <div className="gc-dialogue" aria-live="polite">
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