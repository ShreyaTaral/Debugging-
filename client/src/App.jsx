import { useEffect, useState } from 'react';
import { IntroSequence } from './screens/IntroSequence';
import { JoinScreen } from './screens/JoinScreen';
import { WalkieCutscene } from './screens/WalkieCutscene';
import { LabDoorQuizScreen } from './screens/LabDoorQuizScreen';
import { LevelTransition } from './screens/LevelTransition';
import { QuizScreen } from './screens/QuizScreen';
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
  2: { chapter: 'CHAPTER TWO', title: 'THE DEMOGORGON' },
  3: { chapter: 'CHAPTER THREE', title: 'CLOSE THE GATE' },
};

export default function App() {
  if (isAdminRoute) return <AdminConsole />;
  return <PlayerApp />;
}

function PlayerApp() {
  const [booting, setBooting] = useState(true);
  const [state, setState] = useState(null);
  const [introDone, setIntroDone] = useState(skipIntroParam);
  const [readyPhase, setReadyPhase] = useState('cutscene');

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
      setReadyPhase(state.level === 1 ? 'cutscene' : 'transition');
    } else if (state?.screen === 'quiz') {
      setReadyPhase('cutscene');
    }
  }, [state?.screen, state?.level]);

  const handleJoin = (result) => {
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

  const isL1Ready = state.screen === 'ready' && state.level === 1;
  const isL1Quiz = state.screen === 'quiz' && state.level === 1;

  const showFieldCutscene = isL1Ready && readyPhase === 'cutscene';
  const showL1Transition = isL1Ready && readyPhase === 'transition';
  const showL1GateIntro = isL1Ready && readyPhase === 'gateIntro';

  const showGenericQuiz =
    (state.screen === 'ready' && state.level !== 1) ||
    (state.screen === 'quiz' && state.level !== 1);
  const showChapterTransition = state.screen === 'ready' && state.level !== 1;
  const showDone = state.screen === 'submitted';

  const chapterInfo = CHAPTER_INFO[state.level] || {
    chapter: state.levelLabel,
    title: state.levelName,
  };

  return (
    <>
      {showGenericQuiz && (
        <QuizScreen
          state={state}
          active={state.screen === 'quiz'}
          onSubmit={handleSubmit}
        />
      )}

      {showFieldCutscene && (
        <WalkieCutscene
          key="field"
          username={username}
          variant="field"
          bg="/assets/hawkins-gate.jpg"
          onDone={() => setReadyPhase('transition')}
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
            chapter={chapterInfo.chapter}
            title={chapterInfo.title}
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

      {isL1Quiz && (
        <LabDoorQuizScreen state={state} onSubmit={handleSubmit} />
      )}

      {showChapterTransition && (
        <LevelTransition
          chapter={chapterInfo.chapter}
          title={chapterInfo.title}
          onDone={handleBegin}
        />
      )}

      {showDone && (
        <DoneScreen participant={state.participant} onRestart={handleLeave} />
      )}
    </>
  );
}