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
      aria-label={label}
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onSelect={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        window.getSelection()?.removeAllRanges();
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        onChange(false);
      }}
      onPointerCancel={() => onChange(false)}
      onLostPointerCapture={() => onChange(false)}
    >
      <span className="hold-btn-label" aria-hidden>
        {label}
      </span>
    </button>
  );
}
