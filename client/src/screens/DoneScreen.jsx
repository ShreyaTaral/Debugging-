export function DoneScreen({ participant, onRestart }) {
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

        <footer className="lab-foot">
          <span className="lab-status">Channel Closed</span>
          <button className="btn" onClick={onRestart}>Leave</button>
        </footer>
      </section>
    </div>
  );
}