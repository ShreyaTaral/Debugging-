import { useEffect, useRef, useState } from 'react';

/**
 * Countdown hook.
 * - `deadline` — absolute epoch ms (or null when no timer).
 * - `onExpire` — called once when the countdown hits 0.
 * - `serverRemainingMs` — optional hint from the server. When present, we
 *   build a local deadline from "now + server remaining", so a wrong
 *   client clock can't shift the countdown. The server still enforces
 *   the real deadline on submit.
 */
export function useQuestionTimer(deadline, onExpire, serverRemainingMs = null) {
  const [, force] = useState(0);
  const expiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  const localDeadlineRef = useRef(null);
  const lastDeadlineRef = useRef(null);

  if (deadline !== lastDeadlineRef.current) {
    lastDeadlineRef.current = deadline;
    localDeadlineRef.current = deadline
      ? Date.now() + (serverRemainingMs != null
          ? serverRemainingMs
          : Math.max(0, deadline - Date.now()))
      : null;
    expiredRef.current = false;
  }

  useEffect(() => {
    if (!localDeadlineRef.current) return;
    expiredRef.current = false;

    const tick = () => {
      const rem = localDeadlineRef.current - Date.now();
      if (rem <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpireRef.current?.();
      }
      force(n => n + 1);
    };

    tick();
    const id = setInterval(tick, 150);
    return () => clearInterval(id);
  }, [deadline]);

  return localDeadlineRef.current
    ? Math.max(0, localDeadlineRef.current - Date.now())
    : 0;
}