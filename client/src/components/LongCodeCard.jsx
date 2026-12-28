export function LongCodeCard({ question, value, onChange, onLock, index, total, busy }) {
  const canLock = typeof value === 'string' && value.trim().length > 0;

  const handleKeyDown = (e) => {
    // Ctrl/Cmd + Enter locks in — Enter alone should insert a newline in code
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canLock && !busy) {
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
      <p className="q-sub">Edit the code below to fix the bug.</p>

      <textarea
        className="code-editor"
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        spellCheck={false}
        autoFocus
        rows={Math.max(10, (question.buggyCode || '').split('\n').length + 2)}
      />

      <div className="q-actions">
        <span className="q-hint">
          {canLock ? 'Ctrl/Cmd + Enter to lock in' : 'Fix the code to continue'}
        </span>
        <button className="btn" onClick={onLock} disabled={!canLock || busy}>
          Lock in &amp; continue
        </button>
      </div>
    </div>
  );
}