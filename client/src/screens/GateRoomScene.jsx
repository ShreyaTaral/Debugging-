import { useEffect, useRef, useState } from 'react';
import { DockedWalkie } from '../components/DockedWalkie';
import { SporeOverlay } from '../components/SporeOverlay';

export function GateRoomScene({ username = 'subject', onDone }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [lineIdx, setLineIdx] = useState(-1);

  const lines = [
    { kind: 'unknown', text: "You're in the gate chamber. There it is — the gate. Almost fully open. Over.", ms: 2900 },
    { kind: 'unknown', text: 'The console in front of you runs the shutdown program. Fix the code it gives you to close the gate. Over.', ms: 3300 },
    { kind: 'unknown', text: 'Hard sequences. Ten minutes each. Get through both. Over.', ms: 2500 },
    { kind: 'you', text: 'Copy. Running the shutdown program. Over.', ms: 2000 },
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
        if (!cancelled) onDoneRef.current?.();
      }, acc + 400)
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const activeLine = lineIdx >= 0 && lineIdx < lines.length ? lines[lineIdx] : null;

  return (
    <div className="gate-room-scene">
      <div className="gr-bg" aria-hidden="true">
        <img
          src="/assets/gate-room.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = '/assets/control-room-2.jpg';
          }}
        />
      </div>
      <div className="gr-vignette" aria-hidden="true" />
      <div className="gr-grain" aria-hidden="true" />
      <SporeOverlay varient="heavy" />

      <DockedWalkie speaking={activeLine ? activeLine.kind : null} />

      {activeLine && (
        <div className="gr-dialogue" aria-live="polite">
          <div className={`door-sub-line from-${activeLine.kind}`}>
            {activeLine.kind === 'unknown' && <span className="door-sub-label">[UNKNOWN]</span>}
            {activeLine.kind === 'you' && <span className="door-sub-label">[{username}]</span>}
            <span className="door-sub-text">{activeLine.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}