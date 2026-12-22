import { useEffect, useRef, useState } from 'react';

export function useQuestionTimer(deadline, onExpire) {
  const [remainingMs, setRemainingMs] = useState(() =>
    deadline ? Math.max(0, deadline - Date.now()) : 0
  );
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!deadline) return;
    expiredRef.current = false;

    const tick = () => {
      const rem = deadline - Date.now();
      if (rem <= 0) {
        setRemainingMs(0);
        if (!expiredRef.current) {
          expiredRef.current = true;
          onExpireRef.current?.();
        }
      } else {
        setRemainingMs(rem);
      }
    };

    tick();
    const id = setInterval(tick, 150);
    return () => clearInterval(id);
  }, [deadline]);

  return remainingMs;
}