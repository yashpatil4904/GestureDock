import { useEffect, useRef } from "react";

interface HoldButtonProps {
  className?: string;
  label: string;
  active?: boolean;
  /** When true, the button ignores presses so a parent can drag it. */
  passive?: boolean;
  onChange: (down: boolean) => void;
}

export function HoldButton({ className = "", label, active, passive, onChange }: HoldButtonProps) {
  const onChangeRef = useRef(onChange);
  const pointerRef = useRef<number | null>(null);
  onChangeRef.current = onChange;

  useEffect(() => {
    const release = (event: PointerEvent) => {
      if (pointerRef.current == null || event.pointerId !== pointerRef.current) return;
      pointerRef.current = null;
      onChangeRef.current(false);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      if (pointerRef.current != null) {
        pointerRef.current = null;
        onChangeRef.current(false);
      }
    };
  }, []);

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
        if (passive) return;
        e.preventDefault();
        e.stopPropagation();
        window.getSelection()?.removeAllRanges();
        pointerRef.current = e.pointerId;
        onChange(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* Window pointerup still releases the press. */
        }
      }}
    >
      <span className="hold-btn-label" aria-hidden>
        {label}
      </span>
    </button>
  );
}
