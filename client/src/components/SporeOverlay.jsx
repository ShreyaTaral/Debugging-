import { useMemo } from 'react';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Medium = L2 calibrated (46 spores). Heavy = L3 calibrated:
// data-calib: count 137, speed 1.4, size 1.05, spin 1, angle 0,
// sway 95, blur 2.5, opacity 1.4, tint icy.
const PRESETS = {
  medium: {
    count: 46,
    speed: 1.0,
    sizeScale: 1.0,
    swayScale: 1.0,
    blurScale: 1.0,
    opScale: 1.0,
    rotDeg: 1080,
    seed: 1984,
  },
  heavy: {
    count: 137,
    speed: 1.4,
    sizeScale: 1.05,
    swayScale: 1.35,
    blurScale: 1.3,
    opScale: 1.15,
    rotDeg: 360,
    seed: 3026,
  },
};

export function SporeOverlay({ variant = 'medium', className = '' }) {
  const preset = PRESETS[variant] || PRESETS.medium;

  const spores = useMemo(() => {
    const rand = makeRng(preset.seed);
    const list = [];
    for (let i = 0; i < preset.count; i++) {
      const shape = 1 + Math.floor(rand() * 4);
      const depthRoll = rand();
      const depth = depthRoll < 0.22 ? 'near' : depthRoll < 0.78 ? 'mid' : 'far';

      const base =
        depth === 'near'
          ? 6.2 + rand() * 3.4
          : depth === 'mid'
          ? 3.1 + rand() * 2.5
          : 1.4 + rand() * 1.1;

      const w = base * preset.sizeScale;
      const h = w * (0.72 + rand() * 0.28);

      const sy = rand() * 110 - 5;
      const p1dy = (rand() * 140 - 70) * preset.swayScale;
      const p2dy = (rand() * 140 - 70) * preset.swayScale;
      const maxOp = Math.min(
        0.95,
        ((depth === 'near' ? 0.42 : depth === 'mid' ? 0.55 : 0.34) + rand() * 0.3) *
          preset.opScale
      );
      const baseScale = 0.9 + rand() * 0.22;
      const rotDir = rand() < 0.5 ? -1 : 1;
      const dur = (14 + rand() * 14) / preset.speed;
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
  }, [preset]);

  return (
    <div
      className={`spore-overlay ${variant === 'heavy' ? 'spore-heavy' : ''} ${className}`}
      aria-hidden="true"
    >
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
            '--rot-deg': `${preset.rotDeg}deg`,
            animationDuration: `${s.dur.toFixed(2)}s`,
            animationDelay: `${s.delay.toFixed(2)}s`,
          }}
        />
      ))}
    </div>
  );
}