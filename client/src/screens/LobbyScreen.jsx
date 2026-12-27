import { useEffect } from 'react';
import { apiState } from '../api/client';

export function LobbyScreen({ participant, onState }) {
  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      try {
        const s = await apiState();
        if (!cancelled && s && s.screen !== 'lobby') onState(s);
      } catch (err) {
        if (!cancelled && err && err.code === 401) onState(null);
      }
    };

    poll();
    const id = setInterval(poll, 1500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [onState]);

  return (
    <div className="lobby-screen">
      <div className="lobby-name">{participant?.username}</div>
      <div className="lobby-text">Starting soon</div>
    </div>
  );
}