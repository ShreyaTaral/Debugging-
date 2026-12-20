import { useEffect, useRef } from 'react';

const TIMING = {
  blackHoldMs: 2000,   // pure black pause after surge, before title appears
  animMs: 5000,        // must match the 5s in CSS transition animations
  totalMs: 7200,       // hold + anim + 200ms buffer before unmount
};

export function LevelTransition({
  levelLabel = 'LEVEL 1',
  levelName = 'HAWKINS LAB',
  onDone,
}) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const t = setTimeout(() => onDoneRef.current?.(), TIMING.totalMs);
    return () => clearTimeout(t);
  }, []);

  return (
    <svg
      className="trans-overlay"
      viewBox="0 0 1200 800"
      preserveAspectRatio="xMidYMid slice"
      textRendering="geometricPrecision"
      aria-hidden="true"
    >
      <defs>
        <mask
          id="trans-hole"
          className="trans-mask"
          maskUnits="userSpaceOnUse"
          x="0" y="0" width="1200" height="800"
        >
          <rect x="0" y="0" width="1200" height="800" fill="#fff" />
          <g transform="translate(600 400)">
            <g className="tt-scale">
              <text
                className="tt-line1" x="0" y="-40"
                textAnchor="middle" dominantBaseline="central" fill="#000"
              >{levelLabel}</text>
              <text
                className="tt-line2" x="0" y="64"
                textAnchor="middle" dominantBaseline="central" fill="#000"
              >{levelName}</text>
            </g>
          </g>
        </mask>
      </defs>

      {/* 1. black veil with letter-shaped hole */}
      <rect
        className="tt-veil"
        x="0" y="0" width="1200" height="800"
        fill="#050404"
        mask="url(#trans-hole)"
      />

      {/* 2. cover hides the hole until zoom-through */}
      <rect
        className="tt-cover"
        x="0" y="0" width="1200" height="800"
        fill="#050404"
      />

      {/* 3. visible coral text that scales and fades out */}
      <g transform="translate(600 400)">
        <g className="tt-scale">
          <g className="tt-visible">
            <text
              className="tt-line1" x="0" y="-40"
              textAnchor="middle" dominantBaseline="central" fill="currentColor"
            >{levelLabel}</text>
            <text
              className="tt-line2" x="0" y="64"
              textAnchor="middle" dominantBaseline="central" fill="currentColor"
            >{levelName}</text>
          </g>
        </g>
      </g>
    </svg>
  );
}