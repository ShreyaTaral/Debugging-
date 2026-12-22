export function TimerHud({ remainingMs }) {
  const sec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  const urgency = sec <= 5 ? 'crit' : sec <= 10 ? 'warn' : '';

  return (
    <div className={`timer ${urgency}`} role="timer" aria-label={`${sec} seconds remaining`}>
      <span className="timer-label">Time Left</span>
      <span className="timer-value">{mm}:{ss}</span>
    </div>
  );
}