import { useEffect, useState } from 'react';
import { JoinScreen } from './screens/JoinScreen';
import { LevelTransition } from './screens/LevelTransition';
import { QuizScreen } from './screens/QuizScreen';
import { DoneScreen } from './screens/DoneScreen';
import { AdminConsole } from './screens/AdminConsole';
import { IntroSequence } from './screens/IntroSequence';
import { apiBegin, apiState, apiSubmit, clearToken, getToken, setToken } from './api/client';

const isAdminRoute =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

export default function App() {
  if (isAdminRoute) return <AdminConsole />;
  return <PlayerApp />;
}

function PlayerApp() {
  const [booting, setBooting] = useState(true);
  const [state, setState] = useState(null);
  const [introSeen, setIntroSeen] = useState(() => {
    try { return sessionStorage.getItem('hawkins_intro_seen') === '1'; }
    catch { return false; }
  });
  useEffect(() => {
    document.fonts?.load('700 100px "Cinzel Decorative"').catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!getToken()) { if (!cancelled) setBooting(false); return; }

      for (let attempt = 0; attempt < 4 && !cancelled; attempt++) {
        try {
          const s = await apiState();
          if (!cancelled) { setState(s); setBooting(false); }
          return;
        } catch (err) {
          if (err.code === 401) { clearToken(); break; }
          await new Promise(r => setTimeout(r, 600));
        }
      }
      if (!cancelled) setBooting(false);
    })();

    return () => { cancelled = true; };
  }, []);

  const handleJoin = (result) => {
    setToken(result.token);
    setState(result.state);
  };

  const handleTransitionDone = async () => {
    let delay = 500;
    while (true) {
      try {
        const s = await apiBegin();
        setState(s);
        return;
      } catch (err) {
        if (err.code === 401) { clearToken(); setState(null); return; }
        await new Promise(r => setTimeout(r, delay));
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
      if (!introSeen) {
        return (
          <IntroSequence
            onDone={() => {
              try { sessionStorage.setItem('hawkins_intro_seen', '1'); } catch {}
              setIntroSeen(true);
            }}
          />
        );
      }
      return <JoinScreen onJoin={handleJoin} />;
  }

  const showQuiz = state.screen === 'ready' || state.screen === 'quiz';
  const showTransition = state.screen === 'ready';
  const showDone = state.screen === 'submitted';

  return (
    <>
      {showQuiz && (
        <QuizScreen
          state={state}
          active={state.screen === 'quiz'}
          onSubmit={handleSubmit}
        />
      )}

      {showTransition && (
        <LevelTransition
          levelLabel={state.levelLabel}
          levelName={state.levelName}
          onDone={handleTransitionDone}
        />
      )}

      {showDone && (
        <DoneScreen participant={state.participant} onRestart={handleLeave} />
      )}
    </>
  );
}