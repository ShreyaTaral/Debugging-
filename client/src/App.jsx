import { useEffect, useRef, useState } from 'react';
import { IntroSequence } from './screens/IntroSequence';
import { JoinScreen } from './screens/JoinScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { WalkieCutscene } from './screens/WalkieCutscene';
import { LabDoorQuizScreen } from './screens/LabDoorQuizScreen';
import { L1OutroScene } from './screens/L1OutroScene';
import { ControlRoomScene } from './screens/ControlRoomScene';
import { ControlRoomQuizScreen } from './screens/ControlRoomQuizScreen';
import { L2OutroScene } from './screens/L2OutroScene';
import { GateRoomScene } from './screens/GateRoomScene';
import { GateQuizScreen } from './screens/GateQuizScreen';
import { EndingScene } from './screens/EndingScene';
import { LevelTransition } from './screens/LevelTransition';
import { DoneScreen } from './screens/DoneScreen';
import { AdminConsole } from './screens/AdminConsole';
import {
  apiBegin,
  apiLogTabSwitch,
  apiSaveStoryPhase,
  apiState,
  apiSubmit,
  clearToken,
  getToken,
  setDemoMode,
  setToken,
} from './api/client';

const isAdminRoute =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

// Free demo lives at /demo — its own token slot, its own server-side
// is_demo participants, never mixed into real event data.
const isDemoRoute =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/demo');
if (isDemoRoute) setDemoMode(true);

const skipIntroParam =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).has('skipintro');

const CHAPTER_INFO = {
  1: { chapter: 'CHAPTER ONE', title: 'ENTER THE LAB' },
  2: { chapter: 'CHAPTER TWO', title: 'THE CONTROL ROOM' },
  3: { chapter: 'CHAPTER THREE', title: 'THE GATE' },
};

export default function App() {
  if (isAdminRoute) return <AdminConsole />;
  return (
    <>
      {isDemoRoute && (
        <div className="demo-ribbon" role="status">
          FREE DEMO · not part of the live event
        </div>
      )}
      <PlayerApp />
    </>
  );
}

function PlayerApp() {
  const [booting, setBooting] = useState(true);
  const [state, setState] = useState(null);
  const [readyPhase, setReadyPhase] = useState('field');
  const storyPhaseSave = useRef(Promise.resolve());
  const activeStoryPhase = state?.screen === 'ready'
    ? state.storyPhase || (state.level === 2 ? 'l1Outro' : state.level === 3 ? 'l2Outro' : 'field')
    : readyPhase;

  const [introPlayed, setIntroPlayed] = useState(() => {
    if (skipIntroParam) return true;
    try {
      return sessionStorage.getItem('hawkins_intro_played') === '1';
    } catch {
      return false;
    }
  });

  const [endingSeen, setEndingSeen] = useState(() => {
    try {
      return sessionStorage.getItem('hawkins_ending_seen') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.fonts?.load('700 100px "Cinzel Decorative"').catch(() => {});
  }, []);

  // Boot — resume from token if present
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getToken()) {
        if (!cancelled) setBooting(false);
        return;
      }
      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        try {
          const s = await apiState();
          if (!cancelled) {
            setState(s);
            setBooting(false);
          }
          return;
        } catch (err) {
          if (err.code === 401) {
            clearToken();
            break;
          }
          await new Promise((r) => setTimeout(r, 600));
        }
      }
      if (!cancelled) setBooting(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Handlers (declared before any early return)

  const handleJoin = (result) => {
    try {
      sessionStorage.removeItem('hawkins_intro_played');
      sessionStorage.removeItem('hawkins_ending_seen');
    } catch {}
    setIntroPlayed(skipIntroParam);
    setEndingSeen(false);
    setToken(result.token);
    setState(result.state);
  };

  const handleBegin = async () => {
    let delay = 500;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        let s = await apiBegin();

        // If the server still reports 'ready' (race / event gate), poll until it flips
        let polls = 0;
        while (s && s.screen === 'ready' && polls < 30) {
          await new Promise((r) => setTimeout(r, 400));
          s = await apiState();
          polls += 1;
        }

        setState(s ? { ...s } : null);
        if (s && (s.screen === 'quiz' || s.screen === 'lobby' || s.screen === 'submitted')) {
          return;
        }

        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 1.5, 3000);
      } catch (err) {
        if (err.code === 401) {
          clearToken();
          setState(null);
          return;
        }
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 1.5, 3000);
      }
    }
  };

  const handleSubmit = async (questionId, value) => {
    try {
      const s = await apiSubmit(questionId, value);
      setState(s);
    } catch (err) {
      if (err.code === 401) {
        clearToken();
        setState(null);
      }
      throw err;
    }
  };

  const handleLeave = () => {
    clearToken();
    setState(null);
  };

  const advanceStoryPhase = (phase) => {
    setReadyPhase(phase);
    setState(current => current ? { ...current, storyPhase: phase } : current);
    storyPhaseSave.current = storyPhaseSave.current.catch(() => {}).then(() => apiSaveStoryPhase(phase)).catch(() => {});
  };

  // SERVER SYNC: while in lobby or ready, poll and follow server state changes
  // (covers any missed onDone / begin race — the server is the source of truth)
  useEffect(() => {
    if (!state) return;
    if (state.screen !== 'lobby' && state.screen !== 'ready') return;

    let cancelled = false;
    const id = setInterval(async () => {
      try {
        const s = await apiState();
        if (cancelled || !s) return;
        setState((prev) => {
          if (!prev) return s;
          const changed =
            s.screen !== prev.screen ||
            s.level !== prev.level ||
            s.questionIndex !== prev.questionIndex ||
            s.storyPhase !== prev.storyPhase;
          return changed ? { ...s } : prev;
        });
      } catch (err) {
        if (!cancelled && err && err.code === 401) {
          clearToken();
          setState(null);
        }
      }
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [state?.screen, state?.level, state?.questionIndex]);

  useEffect(() => {
    if (state?.screen !== 'quiz') return;
    let lastSent = 0;
    const log = (eventType) => {
      if (Date.now() - lastSent < 1500) return;
      lastSent = Date.now();
      apiLogTabSwitch(eventType).catch(() => {});
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') log('visibility_hidden'); };
    const onBlur = () => log('window_blur');
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
    };
  }, [state?.screen]);

  // Watchdog: if gate intro finished/docked but we're still in gateIntro, nudge begin
  useEffect(() => {
    if (!(state?.screen === 'ready' && state.level === 1 && activeStoryPhase === 'gateIntro')) {
      return;
    }
    const t = setTimeout(() => {
      handleBegin();
    }, 60000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.screen, state?.level, activeStoryPhase]);

  if (booting) return null;

  if (!state) {
    return <JoinScreen onJoin={handleJoin} demo={isDemoRoute} />;
  }

  if (state.screen === 'lobby') {
    return (
      <LobbyScreen
        participant={state.participant}
        onState={(s) => setState(s)}
      />
    );
  }

  const username = state.participant?.username || 'subject';

  const isL1Ready = state.screen === 'ready' && state.level === 1;
  const isL1Quiz = state.screen === 'quiz' && state.level === 1;

  const isL2Ready = state.screen === 'ready' && state.level === 2;
  const isL2Quiz = state.screen === 'quiz' && state.level === 2;

  const isL3Ready = state.screen === 'ready' && state.level === 3;
  const isL3Quiz = state.screen === 'quiz' && state.level === 3;

  const showFieldCutscene = isL1Ready && activeStoryPhase === 'field';
  const showL1Transition = isL1Ready && activeStoryPhase === 'transition1';
  const showL1GateIntro = isL1Ready && activeStoryPhase === 'gateIntro';

  if (showFieldCutscene && !introPlayed) {
    return (
      <IntroSequence
        onDone={() => {
          try {
            sessionStorage.setItem('hawkins_intro_played', '1');
          } catch {}
          setIntroPlayed(true);
        }}
      />
    );
  }

  const showL1Outro = isL2Ready && activeStoryPhase === 'l1Outro';
  const showControlRoom = isL2Ready && activeStoryPhase === 'controlRoom';
  const showL2Transition = isL2Ready && activeStoryPhase === 'transition2';

  const showL2Outro = isL3Ready && activeStoryPhase === 'l2Outro';
  const showL3Transition = isL3Ready && activeStoryPhase === 'transition3';
  const showGateRoom = isL3Ready && activeStoryPhase === 'gateRoom';

  const isSubmitted = state.screen === 'submitted';
  const showEnding = isSubmitted && !endingSeen;
  const showDone = isSubmitted && endingSeen;

  const chapter2 = CHAPTER_INFO[2];
  const chapter3 = CHAPTER_INFO[3];

  return (
    <>
      {/* ---------- LEVEL 1 ---------- */}
      {showFieldCutscene && (
        <WalkieCutscene
          key="field"
          username={username}
          variant="field"
          bg="/assets/hawkins-gate.jpg"
          endMode="fade"
          onDone={() => advanceStoryPhase('transition1')}
        />
      )}

      {showL1Transition && (
        <>
          <div className="lab-door-scene underlay" aria-hidden="true">
            <div className="door-bg">
              <img src="/assets/lab-door.jpg" alt="" />
            </div>
            <div className="door-vignette" />
            <div className="door-grain" />
          </div>
          <LevelTransition
            chapter={CHAPTER_INFO[1].chapter}
            title={CHAPTER_INFO[1].title}
            onDone={() => advanceStoryPhase('gateIntro')}
          />
        </>
      )}

      {showL1GateIntro && (
        <WalkieCutscene
          key="gate"
          username={username}
          variant="gate"
          bg="/assets/lab-door.jpg"
          endMode="dock"
          introLine={`${username}, do you copy? You've reached the main gate. Over.`}
          pullPrompt="PULL THE ANTENNA TO LOCK SIGNAL"
          conversation={[
            { kind: 'you', text: 'Yes, I am at the main gate.', ms: 2000 },
            { kind: 'unknown', text: 'The blast door is sealed. Use the wall terminal to override the security lock. Over.', ms: 2800 },
            { kind: 'unknown', text: 'Solve the lab sequence — 30 seconds per lock. Do not fail. Over and out.', ms: 2600 },
          ]}
          onDone={handleBegin}
        />
      )}

      {isL1Quiz && <LabDoorQuizScreen state={state} onSubmit={handleSubmit} />}

      {/* ---------- LEVEL 2 ---------- */}
      {showL1Outro && (
        <L1OutroScene
          username={username}
          onDone={() => advanceStoryPhase('controlRoom')}
        />
      )}

      {showControlRoom && (
        <ControlRoomScene
          username={username}
          onDone={() => advanceStoryPhase('transition2')}
        />
      )}

      {showL2Transition && (
        <>
          <div className="control-room-scene underlay" aria-hidden="true">
            <div className="cr-bg">
              <img src="/assets/control-room-2.jpg" alt="" />
            </div>
            <div className="cr-vignette" />
            <div className="cr-grain" />
          </div>
          <LevelTransition
            chapter={chapter2.chapter}
            title={chapter2.title}
            onDone={handleBegin}
          />
        </>
      )}

      {isL2Quiz && (
        <ControlRoomQuizScreen state={state} onSubmit={handleSubmit} />
      )}

      {/* ---------- LEVEL 3 ---------- */}
      {showL2Outro && (
        <L2OutroScene
          username={username}
          onDone={() => advanceStoryPhase('transition3')}
        />
      )}

      {showL3Transition && (
        <>
          <div className="gate-room-scene underlay" aria-hidden="true">
            <div className="gr-bg">
              <img
                src="/assets/gate-room.jpg"
                alt=""
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = '/assets/control-room-2.jpg';
                }}
              />
            </div>
            <div className="gr-vignette" />
            <div className="gr-grain" />
          </div>
          <LevelTransition
            chapter={chapter3.chapter}
            title={chapter3.title}
            onDone={() => advanceStoryPhase('gateRoom')}
          />
        </>
      )}

      {showGateRoom && (
        <GateRoomScene
          username={username}
          onDone={handleBegin}
        />
      )}

      {isL3Quiz && (
        <GateQuizScreen state={state} onSubmit={handleSubmit} />
      )}

      {/* ---------- ENDING ---------- */}
      {showEnding && (
        <EndingScene
          username={username}
          onDone={() => {
            try {
              sessionStorage.setItem('hawkins_ending_seen', '1');
            } catch {}
            setEndingSeen(true);
          }}
        />
      )}

      {showDone && (
        <DoneScreen participant={state.participant} onRestart={handleLeave} />
      )}
    </>
  );
}
