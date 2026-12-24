import { createPortal } from "react-dom";
// Nullmaw: an original bug monster for Techstrom
export default function Monster() {
  return createPortal(
    <div className="monster" role="alert">
      <svg viewBox="0 0 300 260" aria-hidden="true">
        <g fill="none" stroke="#8a5a14" strokeWidth="10" strokeLinecap="round">
          <path d="M80 110 30 80 12 110M75 145 25 150 10 195M90 180 55 215 60 250" />
          <path d="M220 110 270 80 288 110M225 145 275 150 290 195M210 180 245 215 240 250" />
          <path d="M120 60 100 15 70 10M180 60 200 15 230 10" />
        </g>
        <ellipse cx="150" cy="135" rx="82" ry="90" fill="#2b1d07" stroke="#ffb020" strokeWidth="5" />
        <g fill="#c8ff3d">
          <circle cx="115" cy="100" r="15" /><circle cx="185" cy="100" r="15" />
          <circle cx="150" cy="78" r="10" /><circle cx="135" cy="128" r="7" /><circle cx="165" cy="128" r="7" />
        </g>
        <g fill="#ffe2a8">
          <path className="jaw left" d="M105 155Q70 215 145 235L120 210 140 205 115 192 135 180Z" />
          <path className="jaw right" d="M195 155Q230 215 155 235L180 210 160 205 185 192 165 180Z" />
        </g>
      </svg>
      <h2>Time's up!</h2>
      <p>Nullmaw ate your time.</p>
    </div>,
    document.body
  );
}
