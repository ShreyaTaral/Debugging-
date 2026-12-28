export function ShortCodeCard({ question, value, onChange, onLock, index, total, busy }) {
  const lines = (question.buggyCode || '').split('\n');
  const canLock = typeof value === 'string' && value.trim().length > 0;

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && canLock && !busy) {
      e.preventDefault();
      onLock();
    }
  };

  return (
    <div className="q-card">
      <div className="q-top">
        <span className="q-chip">{question.language}</span>
        <span className="q-meta">
          {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
      </div>

      <h2 className="q-prompt">{question.prompt}</h2>

      <div className="code-lines">
        {lines.map((line, i) => {
          const isErr = question.errorLine === i + 1;
          return (
            <div key={i} className={`code-line ${isErr ? 'error' : ''}`}>
              <span className="code-ln">{i + 1}</span>
              <code>{line || ' '}</code>
            </div>
          );
        })}
      </div>

      <label className="code-field-label" htmlFor="shortcode-fix">Corrected line</label>
      <input
        id="shortcode-fix"
        className="code-input"
        type="text"
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Type the corrected line..."
        autoComplete="off"
        spellCheck={false}
        autoFocus
      />

      <div className="q-actions">
        <span className="q-hint">
          {canLock ? 'Enter to lock in' : 'Write your fix to continue'}
        </span>
        <button className="btn" onClick={onLock} disabled={!canLock || busy}>
          Lock in &amp; continue
        </button>
      </div>
    </div>
  );
}