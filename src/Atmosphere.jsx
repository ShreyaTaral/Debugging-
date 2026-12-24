// Drifting spores and distant red lightning behind every page
const spores = Array.from({ length: 45 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  animationDuration: `${9 + (i % 8) * 2}s`,
  animationDelay: `-${(i * 13) % 20}s`,
  width: 2 + (i % 4),
  height: 2 + (i % 4),
}));

export default function Atmosphere() {
  return (
    <div className="atmosphere" aria-hidden="true">
      <div className="lightning" />
      {spores.map((style, i) => <span key={i} style={style} />)}
    </div>
  );
}
