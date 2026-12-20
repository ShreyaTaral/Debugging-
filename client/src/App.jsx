import { JoinScreen } from './screens/JoinScreen';

export default function App() {
  return <JoinScreen onJoin={(s) => console.log('JOIN →', s)} />;
}