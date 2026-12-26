import { useMemo } from 'react';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Calibrated from data-calib: count 79 / speed 1.3 / size 0.7 / spin 3 /
// angle 90 / sway 70 / blur 1.9 / opacity 1.15 / tint icy.
// Here at medium density (default 46 spores) + icy tint preserved.
export function SporeOverlay({ count = 46, className = '' }) {
  const spores = useMemo(() => {
    const rand = makeRng(1984);
    const list = [];
    for (let i = 0; i < count; i++) {
      const shape = 1 + Math.floor(rand() * 4);
      const depthRoll = rand();
      const depth = depthRoll < 0.22 ? 'near' : depthRoll < 0.78 ? 'mid' : 'far';

      const base =
        depth === 'near'
          ? 6.2 + rand() * 3.4
          : depth === 'mid'
          ? 3.1 + rand() * 2.5
          : 1.4 + rand() * 1.1;

      const w = base;
      const h = base * (0.72 + rand() * 0.28);

      const sy = rand() * 110 - 5;
      const p1dy = rand() * 140 - 70;
      const p2dy = rand() * 140 - 70;
      const maxOp =
        (depth === 'near' ? 0.42 : depth === 'mid' ? 0.55 : 0.34) +
        rand() * 0.3;
      const baseScale = 0.9 + rand() * 0.22;
      const rotDir = rand() < 0.5 ? -1 : 1;
      const dur = 14 + rand() * 14;
      const delay = -(rand() * dur);

      list.push({
        id: i,
        shape,
        depth,
        w,
        h,
        sy,
        p1dy,
        p2dy,
        maxOp,
        baseScale,
        rotDir,
        dur,
        delay,
      });
    }
    return list;
  }, [count]);

  return (
    <div className={`spore-overlay ${className}`} aria-hidden="true">
      {spores.map((s) => (
        <div
          key={s.id}
          className={`spore shape-${s.shape} depth-${s.depth}`}
          style={{
            width: `${s.w.toFixed(2)}px`,
            height: `${s.h.toFixed(2)}px`,
            '--sx': '-12.5vw',
            '--sy': `${s.sy.toFixed(2)}vh`,
            '--p1x': 'calc(31.3vw + 0px)',
            '--p1y': `calc(${s.sy.toFixed(2)}vh + ${s.p1dy.toFixed(1)}px)`,
            '--p2x': 'calc(68.8vw + 0px)',
            '--p2y': `calc(${s.sy.toFixed(2)}vh + ${s.p2dy.toFixed(1)}px)`,
            '--ex': '112.5vw',
            '--ey': `${s.sy.toFixed(2)}vh`,
            '--max-op': s.maxOp.toFixed(2),
            '--base-scale': s.baseScale.toFixed(2),
            '--rot-dir': s.rotDir,
            '--rot-deg': '1080deg',
            animationDuration: `${s.dur.toFixed(2)}s`,
            animationDelay: `${s.delay.toFixed(2)}s`,
          }}
        />
      ))}
    </div>
  );
}