import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

const CONFIG = {
  bulb: {
    outerR: 38, outerOpacity: 0.52, outerBlur: 13,
    innerR: 17, innerOpacity: 0.88, innerBlur: 5.5,
    coreR: 4.6,
  },
  flash: {
    normalDuration: 1050,
    normalHoldOffset: 0.72,
    fastDuration: 115,
    debounce: 120,
  },
  storm: { interval: 75, duration: 2300 },
};

const COLORS = {
  red:    { glass: 'url(#glass-red)',    hex: '#ff5a4a' },
  blue:   { glass: 'url(#glass-blue)',   hex: '#5a9cff' },
  teal:   { glass: 'url(#glass-teal)',   hex: '#4cf0d8' },
  amber:  { glass: 'url(#glass-amber)',  hex: '#ffb24d' },
  yellow: { glass: 'url(#glass-yellow)', hex: '#ffe066' },
};

// 1328x768 image coords — use ?calib=1 to drag & copy exact positions
const DEFAULT_BULBS = [

  { l: 'A', x: 573, y: 178, c: 'blue', r: -5 },
  { l: 'B', x: 623, y: 169, c: 'red', r: 4 },
  { l: 'C', x: 672, y: 169, c: 'teal', r: -4 },
  { l: 'D', x: 746, y: 161, c: 'blue', r: 3 },
  { l: 'E', x: 801, y: 162, c: 'amber', r: -3 },
  { l: 'F', x: 867, y: 161, c: 'red', r: 4 },
  { l: 'G', x: 928, y: 158, c: 'teal', r: -4 },
  { l: 'H', x: 998, y: 131, c: 'amber', r: 3 },
  { l: 'I', x: 511, y: 268, c: 'teal', r: -6 },
  { l: 'J', x: 586, y: 266, c: 'red', r: 3 },
  { l: 'K', x: 634, y: 279, c: 'blue', r: -3 },
  { l: 'L', x: 691, y: 273, c: 'amber', r: 3 },
  { l: 'M', x: 748, y: 266, c: 'blue', r: -4 },
  { l: 'N', x: 800, y: 252, c: 'red', r: 2 },
  { l: 'O', x: 861, y: 235, c: 'amber', r: -3 },
  { l: 'P', x: 925, y: 233, c: 'teal', r: 3 },
  { l: 'Q', x: 1068, y: 225, c: 'red', r: -3 },
  { l: 'R', x: 551, y: 362, c: 'teal', r: -4 },
  { l: 'S', x: 602, y: 365, c: 'amber', r: 3 },
  { l: 'T', x: 646, y: 374, c: 'blue', r: -3 },
  { l: 'U', x: 706, y: 371, c: 'red', r: 3 },
  { l: 'V', x: 768, y: 370, c: 'blue', r: -3 },
  { l: 'W', x: 827, y: 363, c: 'amber', r: 4 },
  { l: 'X', x: 880, y: 353, c: 'red', r: -3 },
  { l: 'Y', x: 948, y: 345, c: 'teal', r: 3 },
  { l: 'Z', x: 1054, y: 341, c: 'red', r: 0 },
];

const isCalib =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).has('calib');

export const AlphabetWall = forwardRef(function AlphabetWall(_, ref) {
  const svgRef = useRef(null);
  const [bulbs, setBulbs] = useState(DEFAULT_BULBS);
  const [copied, setCopied] = useState(false);
  const dragRef = useRef(null);

  function getFlash(letter) {
    return svgRef.current?.querySelector(`[data-letter="${letter}"] .flash`) ?? null;
  }

  function flashBulb(letter, { fast = false } = {}) {
    const f = getFlash(letter);
    if (!f) return;
    f.getAnimations().forEach(a => a.cancel());
    f.style.opacity = '';
    if (fast) {
      f.animate([
        { opacity: 0 },
        { opacity: 1, offset: 0.10 },
        { opacity: 1, offset: 0.62 },
        { opacity: 0 },
      ], { duration: CONFIG.flash.fastDuration, easing: 'ease-out' });
    } else {
      f.animate([
        { opacity: 0 },
        { opacity: 1,    offset: 0.06 },
        { opacity: 0.88, offset: 0.11 },
        { opacity: 1,    offset: 0.16 },
        { opacity: 0.96, offset: CONFIG.flash.normalHoldOffset },
        { opacity: 0 },
      ], { duration: CONFIG.flash.normalDuration, easing: 'ease-out' });
    }
  }

  function holdBulb(letter, duration = 500) {
    const f = getFlash(letter);
    if (!f) return;
    f.getAnimations().forEach(a => a.cancel());
    f.style.opacity = '';
    f.animate([
      { opacity: 0 },
      { opacity: 1, offset: 0.08 },
      { opacity: 1, offset: 0.78 },
      { opacity: 0 },
    ], { duration, easing: 'ease-out' });
  }

  function flashWord(word, delay = 150, fast = false) {
    word.toUpperCase().split('').forEach((ch, i) => {
      setTimeout(() => flashBulb(ch, { fast }), i * delay);
    });
  }

  function spellWord(word, stagger = 170, hold = 650) {
    return new Promise(resolve => {
      const letters = word.toUpperCase().split('');
      letters.forEach((ch, i) => {
        setTimeout(() => holdBulb(ch, hold), i * stagger);
      });
      setTimeout(resolve, (letters.length - 1) * stagger + hold);
    });
  }

  function clearAll() {
    DEFAULT_BULBS.forEach(({ l }) => {
      const f = getFlash(l);
      if (!f) return;
      f.getAnimations().forEach(a => a.cancel());
      f.style.opacity = '0';
    });
  }

  function startStorm(duration = CONFIG.storm.duration) {
    return new Promise(resolve => {
      const endAt = performance.now() + duration;
      let tick = 0;
      const id = setInterval(() => {
        if (performance.now() >= endAt) { clearInterval(id); resolve(); return; }
        tick++;
        if (tick % 7 === 0) {
          DEFAULT_BULBS.forEach(b => flashBulb(b.l, { fast: true }));
        } else if (tick % 4 === 0) {
          DEFAULT_BULBS.forEach((b, i) => {
            if (i % 2 === tick % 2) flashBulb(b.l, { fast: true });
          });
        } else {
          const count = 4 + Math.floor(Math.random() * 6);
          for (let i = 0; i < count; i++) {
            const b = DEFAULT_BULBS[Math.floor(Math.random() * DEFAULT_BULBS.length)];
            flashBulb(b.l, { fast: true });
          }
        }
      }, CONFIG.storm.interval);
    });
  }

  useImperativeHandle(ref, () => ({
    flashBulb, flashWord, holdBulb, spellWord, clearAll, startStorm,
  }), []);

  useEffect(() => {
    if (!isCalib) return;
    document.body.classList.add('calib');
    return () => document.body.classList.remove('calib');
  }, []);

  useEffect(() => {
    if (isCalib) return;
    const lastHit = {};
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const ch = e.key.toUpperCase();
      if (!/^[A-Z]$/.test(ch)) return;
      const now = performance.now();
      if (now - (lastHit[ch] || 0) < CONFIG.flash.debounce) return;
      lastHit[ch] = now;
      flashBulb(ch);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toSvg = (e) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  };

  const onPointerDown = (letter, e) => {
    if (!isCalib) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = letter;
  };

  const onPointerMove = (e) => {
    if (!isCalib || !dragRef.current) return;
    const p = toSvg(e);
    const letter = dragRef.current;
    setBulbs(prev =>
      prev.map(b => b.l === letter ? { ...b, x: Math.round(p.x), y: Math.round(p.y) } : b)
    );
  };

  const onPointerUp = () => { dragRef.current = null; };

  const copyBulbs = async () => {
    const lines = bulbs.map(b =>
      `  { l: '${b.l}', x: ${Math.round(b.x)}, y: ${Math.round(b.y)}, c: '${b.c}', r: ${b.r || 0} },`
    );
    const text = `const BULBS = [\n${lines.join('\n')}\n];`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { console.log(text); }
  };

  return (
    <>
      {isCalib && (
        <div className="calib-hud">
          <span>Drag bulbs onto the wire lights</span>
          <button onClick={copyBulbs}>{copied ? 'Copied!' : 'Copy BULBS'}</button>
          <button onClick={() => setBulbs(DEFAULT_BULBS)}>Reset</button>
        </div>
      )}

      <svg
        ref={svgRef}
        className="wall"
        viewBox="0 0 1328 768"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <defs>
          <filter id="blurOuter" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation={CONFIG.bulb.outerBlur} />
          </filter>
          <filter id="blurInner" x="-150%" y="-150%" width="400%" height="400%">
            <feGaussianBlur stdDeviation={CONFIG.bulb.innerBlur} />
          </filter>

          <radialGradient id="glass-red" cx="42%" cy="30%" r="70%">
            <stop offset="0%"   stopColor="#fff" />
            <stop offset="28%"  stopColor="#ffd0c4" />
            <stop offset="58%"  stopColor="#ff6a55" />
            <stop offset="100%" stopColor="#b81d2a" />
          </radialGradient>
          <radialGradient id="glass-blue" cx="42%" cy="30%" r="70%">
            <stop offset="0%"   stopColor="#fff" />
            <stop offset="28%"  stopColor="#d6e6ff" />
            <stop offset="58%"  stopColor="#5a9cff" />
            <stop offset="100%" stopColor="#2355b8" />
          </radialGradient>
          <radialGradient id="glass-teal" cx="42%" cy="30%" r="70%">
            <stop offset="0%"   stopColor="#fff" />
            <stop offset="28%"  stopColor="#d4fff8" />
            <stop offset="58%"  stopColor="#42e8cf" />
            <stop offset="100%" stopColor="#128775" />
          </radialGradient>
          <radialGradient id="glass-amber" cx="42%" cy="30%" r="70%">
            <stop offset="0%"   stopColor="#fff" />
            <stop offset="28%"  stopColor="#ffe9c7" />
            <stop offset="58%"  stopColor="#ffb24d" />
            <stop offset="100%" stopColor="#c46c10" />
          </radialGradient>
          <radialGradient id="glass-yellow" cx="42%" cy="30%" r="70%">
            <stop offset="0%"   stopColor="#fff" />
            <stop offset="28%"  stopColor="#fff9d6" />
            <stop offset="58%"  stopColor="#ffe066" />
            <stop offset="100%" stopColor="#c99b00" />
          </radialGradient>

          <linearGradient id="socketGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%"   stopColor="#151311" />
            <stop offset="40%"  stopColor="#3a342e" />
            <stop offset="70%"  stopColor="#26221e" />
            <stop offset="100%" stopColor="#0e0c0b" />
          </linearGradient>
        </defs>

        <image
          className="wall-image"
          href="/assets/wall.jpg"
          x="0" y="0" width="1328" height="768"
          preserveAspectRatio="xMidYMid slice"
        />

        <g id="bulbLayer">
          {bulbs.map(b => (
            <g
              key={b.l}
              className="bulb"
              data-letter={b.l}
              transform={`translate(${b.x} ${b.y}) rotate(${b.r || 0})`}
              style={isCalib ? { cursor: 'grab', pointerEvents: 'all' } : undefined}
              onPointerDown={(e) => onPointerDown(b.l, e)}
            >
              <g className="flash">
                <circle cx="0" cy="2" r={CONFIG.bulb.outerR} fill={COLORS[b.c].hex} opacity={CONFIG.bulb.outerOpacity} filter="url(#blurOuter)" />
                <circle cx="0" cy="2" r={CONFIG.bulb.innerR} fill={COLORS[b.c].hex} opacity={CONFIG.bulb.innerOpacity} filter="url(#blurInner)" />
                <line x1="0" y1="-17" x2="0" y2="-13" stroke="#1b1815" strokeWidth="1.8" />
                <path d="M -4.2 -13 L 4.2 -13 L 5.0 -7.5 L -5.0 -7.5 Z" fill="url(#socketGrad)" stroke="#100e0c" strokeWidth="0.6" />
                <rect x="-5.2" y="-8.2" width="10.4" height="1.8" rx="0.6" fill="#3c352e" />
                <path
                  d="M -3.2 -7.5 C -4.8 -3.5 -7.6 0.5 -7.6 5.0 C -7.6 9.8 -4.2 13.6 0 13.6 C 4.2 13.6 7.6 9.8 7.6 5.0 C 7.6 0.5 4.8 -3.5 3.2 -7.5 Z"
                  fill={COLORS[b.c].glass}
                  stroke="rgba(255,255,255,0.55)"
                  strokeWidth="0.9"
                />
                <circle cx="0" cy="3.2" r={CONFIG.bulb.coreR} fill="#ffffff" opacity="0.95" />
                <path
                  d="M -1.8 -5 L -1.8 0 L -2.4 3.2 L 0 5.2 L 2.4 3.2 L 1.8 0 L 1.8 -5"
                  fill="none"
                  stroke="rgba(255,245,220,0.9)"
                  strokeWidth="1.0"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M -4.2 -1.2 C -5.5 1.2 -5.7 4.2 -4.9 6.4"
                  fill="none"
                  stroke="rgba(255,255,255,0.78)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <ellipse cx="2.2" cy="9.2" rx="1.6" ry="2.2" fill="rgba(255,255,255,0.45)" />
              </g>
            </g>
          ))}
        </g>
      </svg>
    </>
  );
});