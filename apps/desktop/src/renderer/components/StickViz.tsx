interface StickVizProps {
  x: number;
  y: number;
  label: string;
}

export function StickViz({ x, y, label }: StickVizProps) {
  const cx = 50 + x * 38;
  const cy = 50 - y * 38;
  return (
    <div className="stick-viz">
      <svg viewBox="0 0 100 100" aria-label={label}>
        <circle cx="50" cy="50" r="46" className="stick-ring" />
        <line x1="50" y1="4" x2="50" y2="96" className="stick-cross" />
        <line x1="4" y1="50" x2="96" y2="50" className="stick-cross" />
        <circle cx={cx} cy={cy} r="10" className="stick-knob" />
      </svg>
      <span>{label}</span>
    </div>
  );
}
