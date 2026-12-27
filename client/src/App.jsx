import { useEffect, useState } from 'react';
import { IntroSequence } from './screens/IntroSequence';
import { JoinScreen } from './screens/JoinScreen';
import { WalkieCutscene } from './screens/WalkieCutscene';
import { LabDoorQuizScreen } from './screens/LabDoorQuizScreen';
import { L1OutroScene } from './screens/L1OutroScene';
import { ControlRoomScene } from './screens/ControlRoomScene';
import { ControlRoomQuizScreen } from './screens/ControlRoomQuizScreen';
import { L2OutroScene } from './screens/L2OutroScene';
import { GateRoomScene } from './screens/GateRoomScene';
import { GateQuizScreen } from './screens/GateQuizScreen';
import { GateClosedScene } from './screens/GateClosedScene';
import { LevelTransition } from './screens/LevelTransition';
import { DoneScreen } from './screens/DoneScreen';
import { AdminConsole } from './screens/AdminConsole';
import { apiBegin, apiState, apiSubmit, clearToken, getToken, setToken } from './api/client';

const isAdminRoute =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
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
  return <PlayerApp />;
}

function PlayerApp() {
  const [booting, setBooting] = useState(true);
  const [state, setState] = useState(null);
  const [introDone, setIntroDone] = useState(skipIntroParam);
  const [readyPhase, setReadyPhase] = useState('field');
  const [closedSeen, setClosedSeen] = useState(() => {
    try {
      return sessionStorage.getItem('hawkins_gate_closed') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.fonts?.load('700 100px "Cinzel Decorative"').catch(() => {});
  }, []);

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

  useEffect(() => {
    if (state?.screen === 'ready') {
      if (state.level === 1) setReadyPhase('field');
      else if (state.level === 2) setReadyPhase('l1Outro');
      else setReadyPhase('l2Outro');
    } else if (state?.screen === 'quiz') {
      setReadyPhase('field');
    }
  }, [state?.screen, state?.level]);

  const handleJoin = (result) => {
    try {
      sessionStorage.removeItem('hawkins_gate_closed');
    } catch {}
    setClosedSeen(false);
    setToken(result.token);
    setState(result.state);
  };

  const handleBegin = async () => {
    let delay = 500;
    while (true) {
      try {
        const s = await apiBegin();
        setState(s);
        return;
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

  if (booting) return null;

  if (!state) {
    if (!introDone) {
      return <IntroSequence onDone={() => setIntroDone(true)} />;
    }
    return <JoinScreen onJoin={handleJoin} />;
  }

  const username = state.participant?.username || 'subject';

  // -------- LEVEL 1 --------
  const isL1Ready = state.screen === 'ready' && state.level === 1;
  const isL1Quiz = state.screen === 'quiz' && state.level === 1;

  const showFieldCutscene = isL1Ready && readyPhase === 'field';
  const showL1Transition = isL1Ready && readyPhase === 'transition1';
  const showL1GateIntro = isL1Ready && readyPhase === 'gateIntro';

  // -------- LEVEL 2 --------
  const isL2Ready = state.screen === 'ready' && state.level === 2;
  const isL2Quiz = state.screen === 'quiz' && state.level === 2;

  const showL1Outro = isL2Ready && readyPhase === 'l1Outro';
  const showControlRoom = isL2Ready && readyPhase === 'controlRoom';
  const showL2Transition = isL2Ready && readyPhase === 'transition2';

  // -------- LEVEL 3 --------
  const isL3Ready = state.screen === 'ready' && state.level === 3;
  const isL3Quiz = state.screen === 'quiz' && state.level === 3;

  const showL2Outro = isL3Ready && readyPhase === 'l2Outro';
  const showL3Transition = isL3Ready && readyPhase === 'transition3';
  const showGateRoom = isL3Ready && readyPhase === 'gateRoom';

  // -------- SUBMITTED --------
  const isSubmitted = state.screen === 'submitted';
  const showClosedScene = isSubmitted && !closedSeen;
  const showDone = isSubmitted && closedSeen;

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
          onDone={() => setReadyPhase('transition1')}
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
            onDone={() => setReadyPhase('gateIntro')}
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

      {/* ---------- LEVEL 2 ENTRY ---------- */}
      {showL1Outro && (
        <L1OutroScene
          username={username}
          onDone={() => setReadyPhase('controlRoom')}
        />
      )}

      {showControlRoom && (
        <ControlRoomScene
          username={username}
          onDone={() => setReadyPhase('transition2')}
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

      {/* ---------- LEVEL 3 ENTRY ---------- */}
      {showL2Outro && (
        <L2OutroScene
          username={username}
          onDone={() => setReadyPhase('transition3')}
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
            onDone={() => setReadyPhase('gateRoom')}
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

      {/* ---------- POST LEVEL 3 ---------- */}
      {showClosedScene && (
        <GateClosedScene
          username={username}
          onDone={() => {
            try {
              sessionStorage.setItem('hawkins_gate_closed', '1');
            } catch {}
            setClosedSeen(true);
          }}
        />
      )}

      {showDone && (
        <DoneScreen participant={state.participant} onRestart={handleLeave} />
      )}
    </>
  );
}