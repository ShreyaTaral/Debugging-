export function DoneScreen({ participant, result, onRestart }) {
  const showDev =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('dev');

  return (
    <div className="lab-screen">
      <section className="lab-card">
        <header className="lab-head">
          <div>
            <h1 className="lab-title">Signal Received</h1>
            <div className="lab-subtitle">
              Subject {participant?.username} · {participant?.collegeCode}
            </div>
          </div>
          <span className="signal-tag">Transmission Complete</span>
        </header>

        <p className="done-text">
          All responses recorded. Await further instructions from Hawkins Lab.
        </p>

        {showDev && result && (
          <pre className="dev-box">
{`DEV CHECK
correct: ${result.correct} / ${result.total}
score:   ${result.score}
answers: ${JSON.stringify(result.answers, null, 2)}`}
          </pre>
        )}

        <footer className="lab-foot">
          <span className="lab-status">Channel Closed</span>
          <button className="btn" onClick={onRestart}>Restart Demo</button>
        </footer>
      </section>
    </div>
  );
}