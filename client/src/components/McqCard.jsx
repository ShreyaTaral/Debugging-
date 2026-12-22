export function McqCard({ question, selected, onSelect, onLock, index, total }) {
  const canLock = selected !== null;

  return (
    <div className="q-card">
      <div className="q-top">
        <span className="q-chip">{question.language}</span>
        <span className="q-meta">
          {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
      </div>

      <h2 className="q-prompt">{question.prompt}</h2>

      {question.code && (
        <pre className="q-code"><code>{question.code}</code></pre>
      )}

      <div className="q-options" role="radiogroup" aria-label="Answer options">
        {question.options.map((opt, i) => {
          const isSel = selected === i;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={isSel}
              className={`q-option ${isSel ? 'selected' : ''}`}
              onClick={() => onSelect(i)}
            >
              <span className="q-opt-key">{'ABCD'[i]}</span>
              <code className="q-opt-text">{opt}</code>
            </button>
          );
        })}
      </div>

      <div className="q-actions">
        <span className="q-hint">
          {canLock ? 'Enter to lock in' : 'Select an answer'}
        </span>
        <button className="btn" onClick={onLock} disabled={!canLock}>
          Lock in &amp; continue
        </button>
      </div>
    </div>
  );
}