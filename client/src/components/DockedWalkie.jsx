export function DockedWalkie({ speaking = null, className = '' }) {
  return (
    <div
      className={`walkie-cutscene docked-overlay ${
        speaking ? `speaking speaking-${speaking}` : ''
      } ${className}`}
      aria-hidden="true"
    >
      <div className="walkie-stage">
        <div className="walkie-rig docked">
          <div className="antenna-assembly">
            <div className="ant-seg ant-seg-5" />
            <div className="ant-seg ant-seg-4" />
            <div className="ant-seg ant-seg-3" />
            <div className="ant-seg ant-seg-2" />
            <div className="ant-seg ant-seg-1" />
            <div className="antenna-tip" />
          </div>

          <div className="antenna-mount" />

          <div className="top-deck">
            <div className="knob-base knob-vol">
              <div className="knob-label">VOL</div>
              <div className="knob-cap" />
            </div>
            <div className="knob-base knob-ch">
              <div className="knob-label">CH 11</div>
              <div className="knob-cap" />
            </div>
          </div>

          <div className="ptt-button" />

          <div className="chassis">
            <div className="screw screw-tl" />
            <div className="screw screw-tr" />
            <div className="screw screw-bl" />
            <div className="screw screw-br" />
            <div className="grip-rib grip-l" />
            <div className="grip-rib grip-r" />

            <div className="meter-bezel">
              <div className="meter-screen">
                <svg viewBox="0 0 180 76" className="meter-svg">
                  <path d="M 22 66 A 68 68 0 0 1 158 66" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
                  <path d="M 22 66 A 68 68 0 0 1 56 17" fill="none" stroke="rgba(239,68,68,0.78)" strokeWidth="4" />
                  <path d="M 56 17 A 68 68 0 0 1 118 10" fill="none" stroke="rgba(245,158,11,0.78)" strokeWidth="4" />
                  <path d="M 118 10 A 68 68 0 0 1 158 66" fill="none" stroke="rgba(34,197,94,0.85)" strokeWidth="4" />
                  <g className="needle">
                    <line x1="90" y1="76" x2="90" y2="14" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
                    <circle cx="90" cy="76" r="6" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.5" />
                  </g>
                </svg>
              </div>
            </div>

            <div className="led-bar">
              <div className="led-seg on-green" />
              <div className="led-seg on-green" />
              <div className="led-seg on-yellow" />
              <div className="led-seg on-orange" />
              <div className="led-seg on-green" />
            </div>

            <div className="tx-row">
              <div className="tx-group">
                <div className="tx-led rx-blink" />
                <span className="tx-label">RX</span>
              </div>
              <span className="ext-readout">EXT 100%</span>
            </div>

            <div className="speaker-grille" />

            <div className="brand-plate">
              <div className="brand-title">REALISTIC · TRC-214</div>
              <div className="brand-sub">SUPERCOM 3-CH TRANSCEIVER</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}