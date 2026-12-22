import { useEffect, useState } from 'react';
import { JoinScreen } from './screens/JoinScreen';
import { LevelTransition } from './screens/LevelTransition';
import { QuizScreen } from './screens/QuizScreen';
import { DoneScreen } from './screens/DoneScreen';
import { DEMO_QUESTIONS } from './data/demoQuestions';

export default function App() {
  const [screen, setScreen] = useState('join');
  const [participant, setParticipant] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    document.fonts?.load('700 100px "Cinzel Decorative"').catch(() => {});
  }, []);

  const handleJoin = (p) => {
    setParticipant(p);
    setScreen('transition');
  };

  const handleComplete = (answers) => {
    const correct = answers.reduce(
      (acc, a, i) =>
        acc + (a.selected === DEMO_QUESTIONS[i].correctIndex ? 1 : 0),
      0
    );
    const computed = {
      answers,
      correct,
      total: DEMO_QUESTIONS.length,
      score: correct * 10,
    };
    console.log('QUIZ_COMPLETE', { participant, ...computed });
    setResult(computed);
    setScreen('done');
  };

  const restart = () => {
    setParticipant(null);
    setResult(null);
    setScreen('join');
  };

  return (
    <>
      {screen === 'join' && <JoinScreen onJoin={handleJoin} />}

      {(screen === 'transition' || screen === 'quiz') && (
        <QuizScreen
          questions={DEMO_QUESTIONS}
          timeLimitSec={30}
          active={screen === 'quiz'}
          onComplete={handleComplete}
        />
      )}

      {screen === 'transition' && (
        <LevelTransition
          levelLabel="LEVEL 1"
          levelName="HAWKINS LAB"
          onDone={() => setScreen('quiz')}
        />
      )}

      {screen === 'done' && (
        <DoneScreen
          participant={participant}
          result={result}
          onRestart={restart}
        />
      )}
    </>
  );
}