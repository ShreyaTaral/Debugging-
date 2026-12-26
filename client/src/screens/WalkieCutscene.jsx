import { useEffect, useRef, useState } from 'react';

function buildFieldScript(username) {
  return {
    introLine: `${username}... do you copy? Code Red. I repeat — Code Red. Over.`,
    conversation: [
      { kind: 'unknown', text: 'The Demodogs are here. We need to close the gate. Over.', ms: 2400 },
      { kind: 'unknown', text: "They're inside the lab. Multiple signatures. Over.", ms: 2200 },
      { kind: 'you', text: `Copy, unknown. This is ${username}. I'll reach the main gate soon. Over.`, ms: 2600 },
      { kind: 'unknown', text: 'Be prepared. Over and out.', ms: 1700 },
      { kind: 'unknown', text: 'Gate controls are locked. Solve the lab sequence to open the Hawkins gate. Over.', ms: 2600 },
    ],
  };
}

export function WalkieCutscene({
  username = 'subject',
  variant = 'field',
  bg = '/assets/hawkins-gate.jpg',
  introLine,
  pullPrompt = 'PULL THE ANTENNA TO LOCK SIGNAL',
  conversation,
  endMode = 'fade', // 'fade' | 'dock'
  onDone,
}) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const rigRef = useRef(null);
  const tipRef = useRef(null);
  const pullCueRef = useRef(null);
  const segRefs = useRef([]);
  const ledRefs = useRef([]);
  const needleRef = useRef(null);
  const txLedRef = useRef(null);
  const txLabelRef = useRef(null);
  const extReadoutRef = useRef(null);
  const pttRef = useRef(null);
  const sporesRef = useRef(null);

  const [subtitle, setSubtitle] = useState({ kind: 'status', text: '[STATIC CRACKLING...]' });
  const [subFading, setSubFading] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [docking, setDocking] = useState(false);
  const [showPull, setShowPull] = useState(false);
  const showPullRef = useRef(false);

  const script = buildFieldScript(username);
  const actualIntroLine = introLine ?? script.introLine;
  const actualConversation = conversation ?? script.conversation;

  const introLineRef = useRef(actualIntroLine);
  introLineRef.current = actualIntroLine;
  const conversationRef = useRef(actualConversation);
  conversationRef.current = actualConversation;
  const endModeRef = useRef(endMode);
  endModeRef.current = endMode;

  useEffect(() => {
    let cancelled = false;
    const timers = new Set();
    const later = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id);
        if (!cancelled) fn();
      }, ms);
      timers.add(id);
      return id;
    };
    const sleep = (ms) =>
      new Promise((res) => {
        const id = setTimeout(() => {
          timers.delete(id);
          res();
        }, ms);
        timers.add(id);
      });

    const spores = sporesRef.current;
    if (spores) {
      spores.innerHTML = '';
      for (let i = 0; i < 22; i++) {
        const s = document.createElement('div');
        s.className = 'dust-speck';
        const size = 2 + Math.random() * 4.5;
        s.style.width = `${size}px`;
        s.style.height = `${size * (0.7 + Math.random() * 0.6)}px`;
        s.style.left = `${Math.random() * 100}%`;
        s.style.setProperty('--sway', `${(Math.random() * 80 - 40).toFixed(0)}px`);
        s.style.setProperty('--op', (0.18 + Math.random() * 0.35).toFixed(2));
        const dur = 16 + Math.random() * 18;
        s.style.animationDuration = `${dur.toFixed(1)}s`;
        s.style.animationDelay = `${(-Math.random() * dur).toFixed(1)}s`;
        spores.appendChild(s);
      }
    }

    let audioCtx = null;
    let staticGain = null;
    let staticFilter = null;
    let noiseSource = null;
    let audioUnlocked = false;

    function initAudio() {
      if (audioCtx) {
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      const len = audioCtx.sampleRate * 2;
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const out = buf.getChannelData(0);
      for (let i = 0; i < len; i++) out[i] = Math.random() * 2 - 1;
      noiseSource = audioCtx.createBufferSource();
      noiseSource.buffer = buf;
      noiseSource.loop = true;
      staticFilter = audioCtx.createBiquadFilter();
      staticFilter.type = 'bandpass';
      staticFilter.frequency.value = 1800;
      staticFilter.Q.value = 1.1;
      staticGain = audioCtx.createGain();
      staticGain.gain.value = 0;
      noiseSource.connect(staticFilter);
      staticFilter.connect(staticGain);
      staticGain.connect(audioCtx.destination);
      noiseSource.start();
    }

    function updateStaticVolume() {
      if (!audioCtx || !staticGain || !audioUnlocked) return;
      const target = isTransmittingRef.current
        ? 0.035
        : isLockedRef.current
        ? 0.006
        : Math.max(0.008, (1 - extensionRef.current) * 0.045);
      staticGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.08);
    }

    function unlockAudio() {
      if (audioUnlocked) return;
      audioUnlocked = true;
      initAudio();
      updateStaticVolume();
    }

    function playClick(freq = 1100, dur = 0.03) {
      if (!audioUnlocked || !audioCtx) return;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.4, audioCtx.currentTime + dur);
      g.gain.setValueAtTime(0.055, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    }

    function playChirp() {
      if (!audioUnlocked || !audioCtx) return;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      osc.frequency.setValueAtTime(1480, audioCtx.currentTime + 0.07);
      g.gain.setValueAtTime(0.07, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.16);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.16);
    }

    const isLockedRef = { current: false };
    const isTransmittingRef = { current: false };
    const extensionRef = { current: 0 };
    let lastTick = 0;
    let rafMeters = 0;
    let rafExtend = 0;

    const triggerShake = () => {
      const r = rigRef.current;
      if (!r) return;
      r.classList.remove('shaking');
      void r.offsetWidth;
      r.classList.add('shaking');
      later(() => r.classList.remove('shaking'), 320);
    };

    const fadeTo = async (next) => {
      if (cancelled) return;
      setSubFading(true);
      await sleep(220);
      if (cancelled) return;
      setSubtitle(next);
      setSubFading(false);
    };

    const setTransmitting = (on) => {
      isTransmittingRef.current = on;
      if (pttRef.current) pttRef.current.classList.toggle('pressed', on);
      if (txLedRef.current) {
        txLedRef.current.classList.remove('rx-blink');
        txLedRef.current.classList.toggle('tx-on', on);
      }
      if (txLabelRef.current) {
        txLabelRef.current.textContent = on ? 'TX' : 'RX';
        txLabelRef.current.classList.toggle('tx-active', on);
      }
      if (on) playClick(1500, 0.04);
      else playClick(1050, 0.035);
      updateStaticVolume();
    };

    const updateAntennaVisuals = (ext) => {
      extensionRef.current = ext;
      const lifts = [0, 44, 92, 144, 198];
      segRefs.current.forEach((seg, idx) => {
        if (!seg) return;
        const start = idx * 0.08;
        const local = Math.min(1, Math.max(0, (ext - start) / (1 - start)));
        seg.style.transform = `translateX(-50%) translateY(${-local * lifts[idx]}px)`;
      });
      const tipLift = Math.min(1, Math.max(0, (ext - 0.12) / 0.88)) * 218;
      if (tipRef.current) {
        tipRef.current.style.transform = `translateX(-50%) translateY(${-tipLift}px)`;
      }
      if (extReadoutRef.current) {
        extReadoutRef.current.textContent = `EXT ${Math.round(ext * 100)}%`;
      }
      if (ext > 0.15 && showPullRef.current) {
        showPullRef.current = false;
        setShowPull(false);
      }
      const tick = Math.floor(ext * 5);
      if (tick !== lastTick && tick > 0) {
        lastTick = tick;
        playClick(900 + tick * 110, 0.025);
      }
      updateStaticVolume();
      if (ext >= 0.99 && !isLockedRef.current) lockSignal();
    };

    const runConversation = async () => {
      if (cancelled) return;
      const lines = conversationRef.current || [];
      for (const line of lines) {
        if (cancelled) return;
        if (line.kind === 'you') setTransmitting(true);
        await fadeTo({ kind: line.kind, text: line.text });
        await sleep(line.ms || 2200);
        if (line.kind === 'you') {
          if (cancelled) return;
          setTransmitting(false);
          await sleep(450);
        }
      }
      if (cancelled) return;

      if (endModeRef.current === 'dock') {
        setDocking(true);
        await sleep(750);
        if (cancelled) return;
        onDoneRef.current?.();
      } else {
        setExiting(true);
        await sleep(950);
        if (cancelled) return;
        onDoneRef.current?.();
      }
    };

    const lockSignal = () => {
      if (isLockedRef.current) return;
      isLockedRef.current = true;
      updateAntennaVisuals(1);
      playChirp();
      triggerShake();
      if (txLedRef.current) txLedRef.current.classList.add('rx-blink');
      showPullRef.current = false;
      setShowPull(false);
      fadeTo({ kind: 'status', text: '[SIGNAL LOCKED — CH 11]' });
      later(() => runConversation(), 900);
    };

    let dragging = false;
    let startY = 0;
    let startExt = 0;

    const autoExtend = () => {
      if (isLockedRef.current || cancelled) return;
      const step = () => {
        if (cancelled || isLockedRef.current) return;
        const next = Math.min(1, extensionRef.current + 0.045);
        updateAntennaVisuals(next);
        if (next < 1) rafExtend = requestAnimationFrame(step);
      };
      rafExtend = requestAnimationFrame(step);
    };

    const onDown = (e) => {
      if (isLockedRef.current) return;
      e.stopPropagation();
      unlockAudio();
      dragging = true;
      startY = e.clientY;
      startExt = extensionRef.current;
      try {
        tipRef.current?.setPointerCapture(e.pointerId);
      } catch {}
    };
    const onMove = (e) => {
      if (!dragging) return;
      const dy = startY - e.clientY;
      const next = Math.min(1, Math.max(0, startExt + dy / 210));
      updateAntennaVisuals(next);
    };
    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      const dy = Math.abs(startY - (e.clientY ?? startY));
      if (dy < 6 && extensionRef.current < 1) autoExtend();
    };

    const tip = tipRef.current;
    if (tip) {
      tip.addEventListener('pointerdown', onDown);
      tip.addEventListener('pointermove', onMove);
      tip.addEventListener('pointerup', onUp);
      tip.addEventListener('pointercancel', onUp);
    }

    const animateMeters = () => {
      if (cancelled) return;
      const ext = extensionRef.current;
      let angle = -52 + ext * 96;
      let jitter = (Math.random() - 0.5) * (isLockedRef.current ? 4 : 16);
      if (isTransmittingRef.current) {
        angle = 42;
        jitter = (Math.random() - 0.5) * 8;
      } else if (isLockedRef.current) {
        angle += Math.sin(Date.now() * 0.004) * 3;
      }
      const finalAngle = Math.max(-54, Math.min(48, angle + jitter));
      if (needleRef.current) {
        needleRef.current.style.transform = `rotate(${finalAngle.toFixed(1)}deg)`;
      }
      const level = isTransmittingRef.current ? 5 : Math.round(ext * 5);
      ledRefs.current.forEach((led, idx) => {
        if (!led) return;
        led.className = 'led-seg';
        if (idx < level) {
          if (isTransmittingRef.current) led.classList.add(idx >= 3 ? 'on-red' : 'on-orange');
          else if (idx <= 1) led.classList.add('on-green');
          else if (idx === 2) led.classList.add('on-yellow');
          else if (idx === 3) led.classList.add('on-orange');
          else led.classList.add(isLockedRef.current ? 'on-green' : 'on-red');
        }
      });
      if (isLockedRef.current && !isTransmittingRef.current && txLedRef.current) {
        const blink = Math.floor(Date.now() / 650) % 2 === 0;
        txLedRef.current.classList.toggle('rx-blink', blink);
      }
      rafMeters = requestAnimationFrame(animateMeters);
    };

    updateAntennaVisuals(0);
    rafMeters = requestAnimationFrame(animateMeters);

    later(() => {
      if (cancelled) return;
      fadeTo({ kind: 'unknown', text: introLineRef.current });
    }, 1100);

    later(() => {
      if (cancelled || isLockedRef.current) return;
      fadeTo({ kind: 'status', text: pullPrompt });
      showPullRef.current = true;
      setShowPull(true);
    }, 3900);

    later(() => {
      if (!isLockedRef.current) autoExtend();
    }, 16000);
    later(() => {
      if (!isLockedRef.current) updateAntennaVisuals(1);
    }, 24000);

    return () => {
      cancelled = true;
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      cancelAnimationFrame(rafMeters);
      cancelAnimationFrame(rafExtend);
      if (tip) {
        tip.removeEventListener('pointerdown', onDown);
        tip.removeEventListener('pointermove', onMove);
        tip.removeEventListener('pointerup', onUp);
        tip.removeEventListener('pointercancel', onUp);
      }
      if (audioCtx) {
        try {
          audioCtx.close();
        } catch {}
      }
      if (spores) spores.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, variant, bg, pullPrompt]);

  return (
    <div
      className={`walkie-cutscene ${variant === 'gate' ? 'variant-gate' : ''} ${
        docking ? 'docking' : ''
      }`}
    >
      <div className="hawkins-gate-bg" aria-hidden="true">
        <img src={bg} alt="" />
      </div>
      <div className="room-backdrop" />
      <div className="film-grain" />
      <div ref={sporesRef} className="spores-layer" aria-hidden="true" />

      <div className="walkie-stage">
        <div ref={rigRef} className="walkie-rig">
          <div className="antenna-assembly">
            <div ref={(el) => (segRefs.current[4] = el)} className="ant-seg ant-seg-5" />
            <div ref={(el) => (segRefs.current[3] = el)} className="ant-seg ant-seg-4" />
            <div ref={(el) => (segRefs.current[2] = el)} className="ant-seg ant-seg-3" />
            <div ref={(el) => (segRefs.current[1] = el)} className="ant-seg ant-seg-2" />
            <div ref={(el) => (segRefs.current[0] = el)} className="ant-seg ant-seg-1" />

            <div ref={tipRef} className="antenna-tip" title="Pull antenna">
              <div ref={pullCueRef} className={`pull-cue ${showPull ? 'visible' : ''}`}>
                <span>PULL</span>
                <svg className="pull-arrow" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                </svg>
              </div>
            </div>
          </div>

          <div className="antenna-mount" />

          <div className="top-deck">
            <div className="knob-base knob-vol">
              <div className="knob-label">VOL</div>
              <div className="knob-cap" />
            </div>
            <div className="knob-base knob-ch">
              <div className="knob-label">CH 11</div>
              <div className="knob-cap" />
            </div>
          </div>

          <div ref={pttRef} className="ptt-button" aria-hidden="true" />

          <div className="chassis">
            <div className="screw screw-tl" />
            <div className="screw screw-tr" />
            <div className="screw screw-bl" />
            <div className="screw screw-br" />
            <div className="grip-rib grip-l" />
            <div className="grip-rib grip-r" />

            <div className="meter-bezel">
              <div className="meter-screen">
                <svg viewBox="0 0 180 76" className="meter-svg">
                  <path d="M 22 66 A 68 68 0 0 1 158 66" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
                  <path d="M 22 66 A 68 68 0 0 1 56 17" fill="none" stroke="rgba(239,68,68,0.78)" strokeWidth="4" />
                  <path d="M 56 17 A 68 68 0 0 1 118 10" fill="none" stroke="rgba(245,158,11,0.78)" strokeWidth="4" />
                  <path d="M 118 10 A 68 68 0 0 1 158 66" fill="none" stroke="rgba(34,197,94,0.85)" strokeWidth="4" />
                  <g stroke="rgba(255,255,255,0.45)" strokeWidth="1.2">
                    <line x1="28" y1="62" x2="36" y2="63" />
                    <line x1="40" y1="36" x2="46" y2="41" />
                    <line x1="65" y1="18" x2="68" y2="25" />
                    <line x1="90" y1="12" x2="90" y2="20" />
                    <line x1="115" y1="18" x2="112" y2="25" />
                    <line x1="140" y1="36" x2="134" y2="41" />
                    <line x1="152" y1="62" x2="144" y2="63" />
                  </g>
                  <text x="26" y="56" fill="#fca5a5" fontFamily="JetBrains Mono" fontSize="6.5">LOW</text>
                  <text x="80" y="34" fill="#fde68a" fontFamily="JetBrains Mono" fontSize="7" fontWeight="600">SIGNAL</text>
                  <text x="134" y="56" fill="#86efac" fontFamily="JetBrains Mono" fontSize="6.5">LOCK</text>
                  <g ref={needleRef} className="needle">
                    <line x1="90" y1="76" x2="90" y2="14" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
                    <circle cx="90" cy="76" r="6" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.5" />
                  </g>
                </svg>
              </div>
            </div>

            <div className="led-bar">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="led-seg"
                  ref={(el) => {
                    ledRefs.current[i] = el;
                  }}
                />
              ))}
            </div>

            <div className="tx-row">
              <div className="tx-group">
                <div ref={txLedRef} className="tx-led" />
                <span ref={txLabelRef} className="tx-label">RX</span>
              </div>
              <span ref={extReadoutRef} className="ext-readout">EXT 0%</span>
            </div>

            <div className="speaker-grille" />

            <div className="brand-plate">
              <div className="brand-title">REALISTIC · TRC-214</div>
              <div className="brand-sub">SUPERCOM 3-CH TRANSCEIVER</div>
            </div>
          </div>
        </div>
      </div>

      <div className={`subtitle-band ${subFading || docking ? 'fading' : ''}`} aria-live="polite">
        <div className={`subtitle-line from-${subtitle.kind}`}>
          {subtitle.kind === 'unknown' && <span className="sub-label">[UNKNOWN]</span>}
          {subtitle.kind === 'you' && <span className="sub-label you">[{username}]</span>}
          <span className="sub-text">{subtitle.text}</span>
        </div>
      </div>

      {exiting && <div className="cutscene-fade go" aria-hidden="true" />}
    </div>
  );
}