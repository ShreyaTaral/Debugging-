import { useEffect, useState } from 'react';
import { JoinScreen } from './screens/JoinScreen';
import { LevelTransition } from './screens/LevelTransition';
import { RulesScreen } from './screens/RulesScreen';

export default function App() {
  const [screen, setScreen] = useState('join');
  const [participant, setParticipant] = useState(null);

  // warm up Cinzel Decorative early so the title doesn't swap fonts mid-zoom
  useEffect(() => {
    document.fonts?.load('700 100px "Cinzel Decorative"').catch(() => {});
  }, []);

  const handleJoin = (p) => {
    setParticipant(p);
    setScreen('transition');
  };

  const handleStart = () => {
    console.log('START LEVEL 1 →', participant);
  };

  return (
    <>
      {screen === 'join' && <JoinScreen onJoin={handleJoin} />}

      {(screen === 'transition' || screen === 'rules') && (
        <RulesScreen participant={participant} onStart={handleStart} />
      )}

      {screen === 'transition' && (
        <LevelTransition
          levelLabel="LEVEL 1"
          levelName="HAWKINS LAB"
          onDone={() => setScreen('rules')}
        />
      )}
    </>
  );
}