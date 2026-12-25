import { useEffect, useRef } from 'react';

const TOTAL_MS = 7000;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smoothstep = (edge0, edge1, x) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

export function LevelTransition({
  chapter = 'CHAPTER ONE',
  title = 'ENTER THE LAB',
  onDone,
}) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const introLayerRef = useRef(null);
  const blackCurtainRef = useRef(null);
  const visibleRigRef = useRef(null);
  const maskRigRef = useRef(null);
  const visibleChapterTextRef = useRef(null);
  const grainRef = useRef(null);

  useEffect(() => {
    const introLayer = introLayerRef.current;
    const blackCurtain = blackCurtainRef.current;
    const visibleRig = visibleRigRef.current;
    const maskRig = maskRigRef.current;
    const visibleChapterText = visibleChapterTextRef.current;
    const grainCanvas = grainRef.current;
    const grainCtx = grainCanvas.getContext('2d');

    let grainRaf = 0;
    let rafId = 0;
    let cancelled = false;

    function resizeGrain() {
      grainCanvas.width = Math.max(1, Math.floor(window.innerWidth * 0.4));
      grainCanvas.height = Math.max(1, Math.floor(window.innerHeight * 0.4));
    }
    resizeGrain();
    window.addEventListener('resize', resizeGrain);

    function renderGrain() {
      if (cancelled) return;
      grainRaf = requestAnimationFrame(renderGrain);
      const w = grainCanvas.width;
      const h = grainCanvas.height;
      const img = grainCtx.createImageData(w, h);
      const data = img.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 24;
      }
      grainCtx.putImageData(img, 0, 0);
    }
    grainRaf = requestAnimationFrame(renderGrain);

    function anchorOriginToE() {
      const idx = 5; // E in "CHAPTER ..."
      try {
        const start = visibleChapterText.getStartPositionOfChar(idx);
        const end = visibleChapterText.getEndPositionOfChar(idx);
        const bbox = visibleChapterText.getBBox();
        const cx = (start.x + end.x) / 2;
        const cy = bbox.y + bbox.height * 0.49;
        const origin = `${cx}px ${cy}px`;
        visibleRig.style.transformOrigin = origin;
        maskRig.style.transformOrigin = origin;
      } catch {
        visibleRig.style.transformOrigin = '640px 318px';
        maskRig.style.transformOrigin = '640px 318px';
      }
    }

    let startTime = 0;

    function step(now) {
      if (cancelled) return;
      const elapsed = now - startTime;
      const p = clamp01(elapsed / TOTAL_MS);

      const startScale = 0.68;
      const endScale = 64;
      const zoomCurve = Math.pow(p, 2.35);
      const scale = startScale * Math.pow(endScale / startScale, zoomCurve);

      const curtainAlpha = 1 - smoothstep(0.0, 0.24, p);
      const crimsonAlpha = 1 - smoothstep(0.44, 0.68, p);
      const veilAlpha = 1 - smoothstep(0.86, 1.0, p);

      const tf = `scale(${scale.toFixed(4)})`;
      visibleRig.style.transform = tf;
      maskRig.style.transform = tf;
      blackCurtain.style.opacity = curtainAlpha.toFixed(3);
      visibleRig.style.opacity = crimsonAlpha.toFixed(3);
      introLayer.style.opacity = veilAlpha.toFixed(3);

      if (p < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        blackCurtain.style.opacity = '0';
        introLayer.classList.add('done');
        if (!cancelled) onDoneRef.current?.();
      }
    }

    // ---- playChapterIntro equivalent ----
    introLayer.classList.remove('done');
    introLayer.style.opacity = '1';
    blackCurtain.style.opacity = '1';
    visibleRig.style.opacity = '1';

    // measure with no transform, then set initial scale
    visibleRig.style.transform = 'none';
    maskRig.style.transform = 'none';
    anchorOriginToE();
    visibleRig.style.transform = 'scale(0.68)';
    maskRig.style.transform = 'scale(0.68)';

    startTime = performance.now();
    rafId = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (grainRaf) cancelAnimationFrame(grainRaf);
      window.removeEventListener('resize', resizeGrain);
    };
  }, [chapter, title]);

  return (
    <>
      <div className="chapter-intro-layer" ref={introLayerRef}>
        <svg
          className="chapter-mask-svg"
          viewBox="0 0 1440 810"
          preserveAspectRatio="xMidYMid slice"
          style={{
            fontFamily: '"Times New Roman", Georgia, "Palatino Linotype", serif',
          }}
        >
          <defs>
            <linearGradient id="chapterBloodText" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#b3121b" />
              <stop offset="52%" stopColor="#7d090e" />
              <stop offset="100%" stopColor="#3d0205" />
            </linearGradient>

            <mask id="chapterPunchMask" maskUnits="userSpaceOnUse">
              <rect x="-12000" y="-12000" width="25440" height="24810" fill="#ffffff" />
              <g className="chapter-rig" ref={maskRigRef}>
                <text
                  x="720"
                  y="346"
                  textAnchor="middle"
                  fontSize="82"
                  fontWeight="900"
                  letterSpacing="4"
                  fill="#000000"
                >{chapter}</text>
                <rect x="358" y="385" width="724" height="5.5" fill="#000000" />
                <text
                  x="720"
                  y="474"
                  textAnchor="middle"
                  fontSize="84"
                  fontWeight="900"
                  letterSpacing="3"
                  fill="#000000"
                >{title}</text>
              </g>
            </mask>
          </defs>

          <rect
            x="-12000"
            y="-12000"
            width="25440"
            height="24810"
            fill="#000000"
            mask="url(#chapterPunchMask)"
          />

          <g className="chapter-rig chapter-crimson" ref={visibleRigRef}>
            <text
              ref={visibleChapterTextRef}
              x="720"
              y="346"
              textAnchor="middle"
              fontSize="82"
              fontWeight="900"
              letterSpacing="4"
              fill="url(#chapterBloodText)"
            >{chapter}</text>
            <rect x="358" y="385" width="724" height="5.5" fill="#820a10" />
            <text
              x="720"
              y="474"
              textAnchor="middle"
              fontSize="84"
              fontWeight="900"
              letterSpacing="3"
              fill="url(#chapterBloodText)"
            >{title}</text>
          </g>
        </svg>
      </div>

      <div className="chapter-black-curtain" ref={blackCurtainRef} />
      <canvas className="chapter-grain" ref={grainRef} />
      <div className="chapter-film-overlay" />
    </>
  );
}