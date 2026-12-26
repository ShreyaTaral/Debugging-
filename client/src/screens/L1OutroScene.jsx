import { useEffect, useRef, useState } from 'react';
import { DockedWalkie } from '../components/DockedWalkie';

export function L1OutroScene({ username = 'subject', onDone }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [lineIdx, setLineIdx] = useState(-1);
  const [exiting, setExiting] = useState(false);

  const lines = [
    { kind: 'unknown', text: `Main gate unlocked. Good work, ${username}. Over.`, ms: 2600 },
    { kind: 'unknown', text: 'Corridor is open. Proceed inside to the control room. Over.', ms: 2700 },
    { kind: 'you', text: 'Copy. Heading to the control room. Over.', ms: 2200 },
  ];

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    let acc = 1000;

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
      }, acc + 200)
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const activeLine = lineIdx >= 0 && lineIdx < lines.length ? lines[lineIdx] : null;

  return (
    <div className="l1-outro-scene">
      <div className="l1-outro-bg" aria-hidden="true">
        <img src="/assets/lab-door-open.jpg" alt="" />
      </div>
      <div className="l1-outro-vignette" aria-hidden="true" />
      <div className="l1-outro-grain" aria-hidden="true" />

      <DockedWalkie speaking={activeLine ? activeLine.kind : null} />

      {activeLine && (
        <div className="l1-outro-dialogue" aria-live="polite">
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