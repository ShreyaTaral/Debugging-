import { useEffect, useRef } from 'react';

const DURATION = 24;         // seconds of sequence (then hold + fade)
const HOLD_AFTER_END = 1500; // ms to hold on final frame (during fade-to-black)

export function IntroSequence({ onDone }) {
  const stageRef = useRef(null);
  const grainRef = useRef(null);
  const fadeRef = useRef(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    // Respect reduced-motion — skip immediately
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      const t = setTimeout(() => onDoneRef.current?.(), 400);
      return () => clearTimeout(t);
    }

    const stage = stageRef.current;
    const grainEl = grainRef.current;
    if (!stage || !grainEl) return;

    const TOP = 'TECHSTORM';
    const BOT = 'DEBUGGING';
    const FONT = '"Libre Baskerville","Cinzel",Georgia,"Times New Roman",serif';
    const CUTS = [4.5, 9, 13.5];
    const LOCK_T = 20;
    const LOGO_W = 1600;

    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
    const easeOutQ = t => 1 - (1 - clamp(t)) * (1 - clamp(t));
    function rng(seed) {
      return () => {
        seed |= 0;
        seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }

    const ctx = stage.getContext('2d');
    const gctx = grainEl.getContext('2d');
    const logo = document.createElement('canvas');
    const lctx = logo.getContext('2d');
    const maskC = document.createElement('canvas');
    maskC.width = 128;
    maskC.height = 72;
    const mctx = maskC.getContext('2d');
    let W = 0, H = 0, DPR = 1, BASE = 1, pyr = [];

    function resize() {
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(2, Math.round(window.innerWidth * DPR));
      H = Math.max(2, Math.round(window.innerHeight * DPR));
      stage.width = logo.width = grainEl.width = W;
      stage.height = logo.height = grainEl.height = H;
      pyr = [];
      let w = W, h = H;
      for (let i = 0; i < 5; i++) {
        w = Math.max(2, w >> 1); h = Math.max(2, h >> 1);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        pyr.push({ c, x: c.getContext('2d'), w, h });
      }
      BASE = W / (LOGO_W * 1.15);
    }

    let L = null, N = 0;
    const OFF = [];
    const BOFF = { top: { dx: 0, dy: 0 }, left: { dx: 0, dy: 0 }, right: { dx: 0, dy: 0 } };
    const RD = [];

    function buildLayout() {
      const m = document.createElement('canvas').getContext('2d');
      const SX = 0.9, SY = 1.22, BIG = 1.25;
      const TRK_TOP = -0.035, TRK_BOT = 0.11;
      const meas = (ch, size) => { m.font = `700 ${size}px ${FONT}`; return m.measureText(ch).width * SX; };
      const asc = size => { m.font = `700 ${size}px ${FONT}`; const a = m.measureText('H').actualBoundingBoxAscent; return (a || size * 0.7) * SY; };
      const n = TOP.length;
      const isBig = i => i === 0 || i === n - 1;

      let tot100 = 0;
      for (let i = 0; i < n; i++) tot100 += meas(TOP[i], 100 * (isBig(i) ? BIG : 1)) + (i < n - 1 ? TRK_TOP * 100 * SX : 0);
      const F = 100 * LOGO_W / tot100;
      const capV = asc(F);

      const top = [];
      let x = -LOGO_W / 2;
      for (let i = 0; i < n; i++) {
        const size = F * (isBig(i) ? BIG : 1);
        const w = meas(TOP[i], size);
        top.push({ ch: TOP[i], x, w, size, base: capV * (isBig(i) ? BIG : 1) });
        x += w + TRK_TOP * F * SX;
      }

      const Fd = F * 0.36, debCap = asc(Fd);
      const gapL = top[0].x + top[0].w, gapR = top[n - 1].x, gapC = (gapL + gapR) / 2;
      const bw = [...BOT].map(ch => meas(ch, Fd));
      const wordW = bw.reduce((a, b) => a + b, 0) + TRK_BOT * Fd * SX * (BOT.length - 1);
      const debTop = capV * 1.07, debBase = debTop + debCap;
      const bot = [];
      let bx = gapC - wordW / 2, cx = bx;
      for (let i = 0; i < BOT.length; i++) {
        bot.push({ ch: BOT[i], x: cx, w: bw[i], size: Fd, base: debBase });
        cx += bw[i] + TRK_BOT * Fd * SX;
      }

      const bt = capV * 0.03;
      const yTop = -capV * 0.2 - bt / 2;
      const yMid = debTop + debCap / 2;
      const padA = F * 0.07, padB = F * 0.09;
      const bars = {
        top: { x0: -LOGO_W / 2, x1: LOGO_W / 2, y: yTop },
        left: { x0: gapL + padA, x1: bx - padB, y: yMid },
        right: { x0: bx + wordW + padB, x1: gapR - padA, y: yMid },
      };

      const shift = -((yTop - bt / 2) + debBase) / 2;
      const letters = top.concat(bot);
      for (const g of letters) { g.base += shift; g.font = `700 ${g.size}px ${FONT}`; }
      bars.top.y += shift; bars.left.y += shift; bars.right.y += shift;

      N = letters.length;
      L = {
        F, Fd, capV, bt, SX, SY, letters,
        top: letters.slice(0, n), bot: letters.slice(n), bars,
        topY: shift, yb: capV + shift, debMid: yMid + shift,
      };

      const r = rng(1984);
      for (let i = 0; i < N; i++) {
        OFF[i] = { dx: 0, dy: 0, rot: 0 };
        RD[i] = { dx: (r() - .5) * 230, dy: (r() - .5) * 120, rot: (r() - .5) * .13, ph: r() * 6.283 };
      }
    }

    function compose(t) {
      const T = L.top, B = L.bot;
      for (let i = 0; i < N; i++) { const o = OFF[i]; o.dx = o.dy = o.rot = 0; }
      for (const k in BOFF) BOFF[k].dx = BOFF[k].dy = 0;
      let cam, d = 0, id;

      if (t < CUTS[0]) {
        id = 1;
        const p = t / CUTS[0], e = lerp(p, easeOutQ(p), 0.45);
        const a = T[0], b = T[1];
        cam = {
          cx: lerp(a.x + a.w * 0.78, b.x + b.w * 0.30, e),
          cy: lerp(L.topY + L.capV * 0.12, L.topY + L.capV * 0.52, e),
          zoom: lerp(4.0, 3.15, e), rot: lerp(0.07, 0, e),
        };
        d = 0.5 * (1 - easeOut(p * 1.5));
      } else if (t < CUTS[1]) {
        id = 2;
        const p = (t - CUTS[0]) / (CUTS[1] - CUTS[0]), e = easeOutQ(p);
        const s = T[5];
        cam = {
          cx: s.x + s.w / 2 + lerp(-25, 25, p),
          cy: L.topY + L.capV * 0.52 + lerp(25, -15, p),
          zoom: lerp(3.5, 2.8, e), rot: lerp(-0.035, 0.02, p),
        };
        OFF[4].dx = 240 * (1 - e); OFF[4].dy = -30 * (1 - e);
        OFF[5].dx = -240 * (1 - e);
        OFF[6].dx = 300 * (1 - e); OFF[6].dy = 30 * (1 - e);
        d = Math.pow(clamp(1 - p * 1.1), 1.3);
      } else if (t < CUTS[2]) {
        id = 3;
        const lt = t - CUTS[1], p = lt / (CUTS[2] - CUTS[1]);
        const g = B[2];
        cam = {
          cx: g.x + g.w * 0.2 + lerp(-10, 40, p),
          cy: L.debMid + lerp(-55, 55, easeOutQ(p) * 0.5 + p * 0.5),
          zoom: lerp(3.4, 3.0, p), rot: lerp(0.015, -0.01, p),
        };
        BOFF.left.dx = -520 * (1 - easeOut((lt - 0.1) / 3.2));
        d = 0.3 * (1 - easeOut(p * 2));
      } else {
        id = 4;
        const p = clamp((t - CUTS[2]) / (DURATION - CUTS[2]));
        const ze = 1 - Math.pow(1 - p, 2.2);
        cam = {
          cx: lerp(18, 0, ze), cy: lerp(-14, 0, ze),
          zoom: lerp(1.35, 1.0, ze), rot: lerp(-0.012, 0, ze),
        };
        const pl = clamp((t - CUTS[2]) / (LOCK_T - CUTS[2]));
        const k = 1 - pl * pl * (3 - 2 * pl);
        for (let i = 0; i < N; i++) {
          const g = L.letters[i], rd = RD[i], o = OFF[i];
          const mid = g.x + g.w / 2;
          o.dx = (rd.dx + (mid / (LOGO_W / 2)) * 70) * k + Math.cos(t * .9 + rd.ph) * 5 * k;
          o.dy = rd.dy * k + Math.sin(t * 1.1 + rd.ph) * 5 * k;
          o.rot = rd.rot * k;
        }
        BOFF.left.dx = -240 * k; BOFF.right.dx = 240 * k; BOFF.top.dy = -44 * k;
      }
      return { cam, d, id };
    }

    const vis = [];
    function drawLogo(c, cam, cs, d, gain) {
      const G = L.letters, SX = L.SX, SY = L.SY, bt = L.bt, bars = L.bars;
      const wd = 1 + d * 2.6;
      const caW = (1.0 + d * 2.2) * DPR / cs;
      const halfDiag = Math.hypot(W, H) / 2 / cs;

      for (let i = 0; i < N; i++) {
        const g = G[i], o = OFF[i];
        const mx = g.x + o.dx + g.w / 2, my = g.base + o.dy - L.capV * 0.5;
        vis[i] = Math.hypot(mx - cam.cx, my - cam.cy) < halfDiag + g.size * 1.6 + 120;
      }

      const passes = [
        { col: '#7a0000', lw: 9 * wd, blw: bt * 2.1, a: .9, blur: Math.min(34 * cs * gain, 64 * DPR), sh: '#7a0000' },
        { col: '#d10000', lw: 5 * wd, blw: bt * 1.15, a: .95, blur: Math.min(13 * cs * gain, 26 * DPR), sh: '#d10000' },
        'fill',
        { col: '#ff2e2e', lw: 2.5 * wd, blw: bt * .62, a: 1 - .45 * d, blur: Math.min(4 * cs, 8 * DPR), sh: '#ff2e2e' },
        { col: '#ffb487', lw: .85 * wd, blw: bt * .22, a: .55 * (1 - d), blur: 0 },
        { col: '#ff1010', lw: 2.1 * wd, blw: bt * .5, a: .55, blur: 0, dx: caW, comp: 'lighter' },
        { col: '#1c4bff', lw: 1.7 * wd, blw: bt * .4, a: .24, blur: 0, dx: -caW, comp: 'lighter' },
      ];

      c.textBaseline = 'alphabetic'; c.textAlign = 'left';
      c.lineJoin = 'miter'; c.miterLimit = 3; c.lineCap = 'butt';

      for (const ps of passes) {
        let font = '';
        if (ps === 'fill') {
          c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
          c.shadowColor = 'rgba(0,0,0,0)'; c.shadowBlur = 0;
          c.fillStyle = 'rgba(3,0,0,0.82)';
          for (let i = 0; i < N; i++) {
            if (!vis[i]) continue;
            const g = G[i], o = OFF[i];
            if (g.font !== font) { c.font = g.font; font = g.font; }
            c.save(); c.translate(g.x + o.dx, g.base + o.dy);
            if (o.rot) c.rotate(o.rot);
            c.scale(SX, SY);
            c.fillText(g.ch, 0, 0); c.restore();
          }
          continue;
        }
        if (ps.a <= 0.02) continue;
        const dx = ps.dx || 0;
        c.globalCompositeOperation = ps.comp || 'source-over';
        c.globalAlpha = ps.a; c.strokeStyle = ps.col; c.lineWidth = ps.lw;
        if (ps.blur > 0) { c.shadowColor = ps.sh; c.shadowBlur = ps.blur; }
        else { c.shadowColor = 'rgba(0,0,0,0)'; c.shadowBlur = 0; }

        for (let i = 0; i < N; i++) {
          if (!vis[i]) continue;
          const g = G[i], o = OFF[i];
          if (g.font !== font) { c.font = g.font; font = g.font; }
          c.save(); c.translate(g.x + o.dx + dx, g.base + o.dy);
          if (o.rot) c.rotate(o.rot);
          c.scale(SX, SY);
          c.strokeText(g.ch, 0, 0); c.restore();
        }
        c.lineWidth = ps.blw;
        for (const k of ['top', 'left', 'right']) {
          const b = bars[k], bo = BOFF[k];
          c.beginPath();
          c.moveTo(b.x0 + bo.dx + dx, b.y + bo.dy);
          c.lineTo(b.x1 + bo.dx + dx, b.y + bo.dy);
          c.stroke();
        }
      }
    }

    function updateMask(tm, lift) {
      const mw = 128, mh = 72;
      mctx.globalCompositeOperation = 'source-over';
      mctx.clearRect(0, 0, mw, mh);
      mctx.fillStyle = `rgba(0,0,0,${0.30 + 0.38 * lift})`;
      mctx.fillRect(0, 0, mw, mh);
      const blobs = [
        [.5 + .38 * Math.sin(tm * .37), .5 + .30 * Math.cos(tm * .29), .55],
        [.5 + .40 * Math.cos(tm * .23 + 1.7), .45 + .35 * Math.sin(tm * .41 + .6), .46],
        [.5 + .32 * Math.sin(tm * .51 + 3.0), .5 + .40 * Math.sin(tm * .19 + 2.0), .36],
        [.5 + .45 * Math.cos(tm * .13 + 4.4), .5 + .25 * Math.cos(tm * .33 + 1.1), .30],
      ];
      for (const [x, y, r] of blobs) {
        const g = mctx.createRadialGradient(x * mw, y * mh, 0, x * mw, y * mh, r * mw);
        g.addColorStop(0, 'rgba(0,0,0,.85)');
        g.addColorStop(.6, 'rgba(0,0,0,.35)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        mctx.fillStyle = g; mctx.fillRect(0, 0, mw, mh);
      }
    }

    const tiles = [];
    (function makeTiles() {
      for (let k = 0; k < 6; k++) {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const x = c.getContext('2d');
        const im = x.createImageData(256, 256);
        const dta = im.data;
        for (let i = 0; i < 65536; i++) {
          let v = Math.pow(Math.random(), 1.25) * 255;
          if (Math.random() < 0.003) v = 255;
          dta[i * 4] = dta[i * 4 + 1] = dta[i * 4 + 2] = v;
          dta[i * 4 + 3] = 255;
        }
        x.putImageData(im, 0, 0);
        tiles.push(c);
      }
    })();
    const tilePat = tiles.map(c => gctx.createPattern(c, 'repeat'));

    function drawGrain() {
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      gctx.globalAlpha = 1;
      gctx.fillStyle = tilePat[(Math.random() * tilePat.length) | 0];
      gctx.translate(-Math.random() * 256, -Math.random() * 256);
      gctx.fillRect(0, 0, W + 256, H + 256);
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      const specks = (Math.random() * 4) | 0;
      for (let i = 0; i < specks; i++) {
        gctx.fillStyle = `rgba(255,255,255,${.5 + Math.random() * .5})`;
        gctx.beginPath();
        gctx.arc(Math.random() * W, Math.random() * H, (.6 + Math.random() * 2) * DPR, 0, 6.283);
        gctx.fill();
      }
      if (Math.random() < 0.04) {
        gctx.fillStyle = 'rgba(255,255,255,.55)';
        gctx.fillRect(Math.random() * W, 0, DPR, H);
      }
    }

    const film = { gx: 0, gy: 0, flick: 1 };

    function render(t, tm) {
      const C = compose(t), cam = C.cam, d = C.d;
      const cs = BASE * cam.zoom;

      const pp = clamp((t - 20.3) / 2.2), pulse = Math.pow(Math.sin(Math.PI * pp), 2);
      const gain = 1 + 0.6 * pulse;

      // background + crimson haze (haze alpha lowered for moodier look)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.filter = 'none';
      ctx.fillStyle = '#020000';
      ctx.fillRect(0, 0, W, H);
      const hz = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.62);
      const ha = 0.12 + 0.03 * Math.sin(tm * 0.8) + 0.06 * pulse;
      hz.addColorStop(0, `rgba(100,0,6,${ha})`);
      hz.addColorStop(.55, `rgba(50,0,3,${ha * .45})`);
      hz.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hz;
      ctx.fillRect(0, 0, W, H);

      // logo layer
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.globalCompositeOperation = 'source-over';
      lctx.globalAlpha = 1;
      lctx.shadowBlur = 0;
      lctx.clearRect(0, 0, W, H);
      lctx.save();
      lctx.translate(W / 2, H / 2);
      lctx.rotate(cam.rot);
      lctx.scale(cs, cs);
      lctx.translate(-cam.cx, -cam.cy);
      drawLogo(lctx, cam, cs, d, gain);
      lctx.restore();

      updateMask(tm, pulse * 0.6);
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.globalAlpha = 1;
      lctx.globalCompositeOperation = 'destination-in';
      lctx.imageSmoothingEnabled = true;
      lctx.imageSmoothingQuality = 'high';
      lctx.drawImage(maskC, 0, 0, W, H);
      lctx.globalCompositeOperation = 'source-over';

      // bloom pyramid
      let src = logo;
      for (const lv of pyr) {
        lv.x.imageSmoothingEnabled = true;
        lv.x.imageSmoothingQuality = 'medium';
        lv.x.clearRect(0, 0, lv.w, lv.h);
        lv.x.drawImage(src, 0, 0, lv.w, lv.h);
        src = lv.c;
      }

      // composite (brightness lowered with * 0.82)
      const fade = clamp(tm / 0.5);
      const lightMul = film.flick * fade * 0.82;
      ctx.save();
      ctx.translate(film.gx, film.gy);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = lightMul;
      if (d > 0.04 && 'filter' in ctx) ctx.filter = `blur(${(d * 6.5 * DPR).toFixed(1)}px)`;
      ctx.drawImage(logo, 0, 0);
      ctx.filter = 'none';
      const ba = [0, .34, .42, .52, .55];
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      for (let k = 1; k < pyr.length; k++) {
        ctx.globalAlpha = Math.min(1, ba[k] * gain * lightMul);
        ctx.drawImage(pyr[k].c, 0, 0, W, H);
      }
      ctx.restore();

      // splice flash on cuts
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      let fl = 0;
      for (const c of CUTS) if (t >= c && t < c + 0.09) fl = 0.10 * (1 - (t - c) / 0.09);
      if (fl > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1;
        ctx.fillStyle = `rgba(255,50,30,${fl})`;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    resize();
    window.addEventListener('resize', resize);

    let cancelled = false;
    let rafId = 0;
    let lastFilm = -1;
    let t0 = 0;
    let state = 'loading';
    let doneCalled = false;
    let doneTimer = 0;

    function frame(now) {
      if (cancelled) return;
      rafId = requestAnimationFrame(frame);
      if (!L || state === 'loading') return;
      const tm = (now - t0) / 1000;
      const t = Math.min(tm, DURATION);

      const fi = Math.floor(tm * 24);
      if (fi !== lastFilm) {
        lastFilm = fi;
        film.gx = (Math.sin(tm * 1.7) * 0.7 + (Math.random() - .5) * 1.2) * DPR;
        film.gy = (Math.sin(tm * 1.3 + 1) * 0.5 + (Math.random() - .5) * 1.0) * DPR;
        const n = Math.sin(tm * 13.1) * .5 + Math.sin(tm * 7.3 + 1) * .3 + Math.sin(tm * 31.7) * .2;
        film.flick = 0.955 + 0.04 * n + (Math.random() < 0.012 ? -0.14 : 0);
        drawGrain();
      }
      render(t, tm);

      if (tm >= DURATION && !doneCalled) {
        doneCalled = true;
        if (fadeRef.current) fadeRef.current.style.opacity = '1';
        doneTimer = setTimeout(() => {
          if (!cancelled) onDoneRef.current?.();
        }, HOLD_AFTER_END);
      }
    }
    rafId = requestAnimationFrame(frame);

    (async function boot() {
      try {
        const wait = new Promise(r => setTimeout(r, 2500));
        const fonts = Promise.all([
          document.fonts.load('700 100px "Libre Baskerville"'),
          document.fonts.load('700 100px "Cinzel"'),
        ]).catch(() => {});
        await Promise.race([fonts, wait]);
      } catch (e) {}
      if (cancelled) return;
      buildLayout();
      t0 = performance.now();
      state = 'playing';
    })();

    return () => {
      cancelled = true;
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafId);
      if (doneTimer) clearTimeout(doneTimer);
    };
  }, []);

  return (
    <div className="intro-root" aria-hidden="true">
      <canvas ref={stageRef} className="intro-stage" />
      <canvas ref={grainRef} className="intro-grain" />
      <div className="intro-vignette" />
      <div ref={fadeRef} className="intro-fadeover" />
    </div>
  );
}