interface HoldButtonProps {
  className?: string;
  label: string;
  active?: boolean;
  onChange: (down: boolean) => void;
}

export function HoldButton({ className = "", label, active, onChange }: HoldButtonProps) {
  return (
    <button
      type="button"
      className={`hold-btn ${className} ${active ? "active" : ""}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
    >
      {label}
    </button>
  );
}
