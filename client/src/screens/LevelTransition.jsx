import { useEffect, useRef } from 'react';

const TIMING = {
  blackHoldMs: 2000,
  animMs: 4500,
  totalMs: 6750,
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
        <radialGradient id="transGlowGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ff5a4a" stopOpacity=".26" />
          <stop offset="60%" stopColor="#ff5a4a" stopOpacity=".08" />
          <stop offset="100%" stopColor="#ff5a4a" stopOpacity="0" />
        </radialGradient>

        <mask
          id="trans-hole"
          className="trans-mask"
          maskUnits="userSpaceOnUse"
          x="0" y="0" width="1200" height="800"
        >
          <rect x="0" y="0" width="1200" height="800" fill="#fff" />
          <g className="tt-scale">
            <text
              className="tt-line1" x="600" y="360"
              textAnchor="middle" dominantBaseline="central" fill="#000"
            >{levelLabel}</text>
            <text
              className="tt-line2" x="600" y="460"
              textAnchor="middle" dominantBaseline="central" fill="#000"
            >{levelName}</text>
          </g>
        </mask>
      </defs>

      <rect
        className="tt-veil"
        x="0" y="0" width="1200" height="800"
        fill="#050404"
        mask="url(#trans-hole)"
      />

      <rect
        className="tt-cover"
        x="0" y="0" width="1200" height="800"
        fill="#050404"
      />

      <g className="tt-scale">
        <ellipse
          className="tt-glow"
          cx="600" cy="410" rx="560" ry="260"
          fill="url(#transGlowGrad)"
        />
        <g className="tt-visible">
          <text
            className="tt-line1" x="600" y="360"
            textAnchor="middle" dominantBaseline="central" fill="currentColor"
          >{levelLabel}</text>
          <text
            className="tt-line2" x="600" y="460"
            textAnchor="middle" dominantBaseline="central" fill="currentColor"
          >{levelName}</text>
        </g>
      </g>
    </svg>
  );
}