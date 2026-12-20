export function RulesScreen({ participant, onStart }) {
  return (
    <div className="lab-screen">
      <section className="lab-card">
        <header className="lab-head">
          <div>
            <h1 className="lab-title">Mission Briefing</h1>
            <div className="lab-subtitle">
              Hawkins Lab · Subject {participant?.username} · {participant?.collegeCode}
            </div>
          </div>
          <span className="signal-tag">Signal Locked</span>
        </header>

        <div className="rules-levels">
          <div className="rule-card">
            <div className="lv-n">LEVEL 01</div>
            <div className="lv-name">Hawkins</div>
            <div className="lv-meta">10 MCQs · 30s each<br />HTML · Python · Java</div>
          </div>
          <div className="rule-card">
            <div className="lv-n">LEVEL 02</div>
            <div className="lv-name">The Upside Down</div>
            <div className="lv-meta">5 short code · 3m each<br />Python · Java</div>
          </div>
          <div className="rule-card">
            <div className="lv-n">LEVEL 03</div>
            <div className="lv-name">The Demogorgon</div>
            <div className="lv-meta">2 long code · 10m each<br />Java · C</div>
          </div>
        </div>

        <ul className="lab-rules">
          <li>Every question has its own timer. When time runs out, your current answer auto-submits.</li>
          <li>Locking in advances immediately — you cannot go back to a previous question.</li>
          <li>Do not refresh or close the tab once the test starts.</li>
          <li>Total event time: ~40 minutes. One attempt only.</li>
        </ul>

        <footer className="lab-foot">
          <span className="lab-status">System Ready · Waiting for Subject</span>
          <button className="btn" onClick={onStart}>Start Level 1</button>
        </footer>
      </section>
    </div>
  );
}