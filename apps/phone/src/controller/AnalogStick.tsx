import { useCallback, useRef } from "react";

interface AnalogStickProps {
  label?: string;
  value: { x: number; y: number };
  onChange: (x: number, y: number) => void;
  /** Stick click (L3 / R3) — fires on double-tap near center. */
  onClick?: (down: boolean) => void;
  clickActive?: boolean;
}

export function AnalogStick({
  label,
  value,
  onChange,
  onClick,
  clickActive,
}: AnalogStickProps) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const lastTapRef = useRef(0);
  const clickHeldRef = useRef(false);

  const updateFromEvent = useCallback(
    (clientX: number, clientY: number) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = Math.min(rect.width, rect.height) * 0.42;
      let dx = (clientX - cx) / radius;
      let dy = (cy - clientY) / radius;
      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }
      onChange(dx, dy);
    },
    [onChange],
  );

  const releaseClick = useCallback(() => {
    if (!clickHeldRef.current) return;
    clickHeldRef.current = false;
    onClick?.(false);
  }, [onClick]);

  return (
    <div className="stick-wrap">
      {label ? <span className="ctrl-label">{label}</span> : null}
      <div
        className={`stick-base ${active.current ? "is-held" : ""} ${clickActive ? "is-clicked" : ""}`}
        ref={ref}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.preventDefault();
          active.current = true;
          window.getSelection()?.removeAllRanges();
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.classList.add("is-held");
          updateFromEvent(e.clientX, e.clientY);

          // Double-tap near center = L3/R3 click while held
          const now = performance.now();
          const el = ref.current;
          if (el && onClick) {
            const rect = el.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            const nearCenter =
              Math.hypot(e.clientX - cx, e.clientY - cy) <
              Math.min(rect.width, rect.height) * 0.22;
            if (nearCenter && now - lastTapRef.current < 280) {
              clickHeldRef.current = true;
              onClick(true);
            }
            lastTapRef.current = now;
          }
        }}
        onPointerMove={(e) => {
          if (!active.current) return;
          updateFromEvent(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          active.current = false;
          e.currentTarget.classList.remove("is-held");
          onChange(0, 0);
          releaseClick();
        }}
        onPointerCancel={(e) => {
          active.current = false;
          e.currentTarget.classList.remove("is-held");
          onChange(0, 0);
          releaseClick();
        }}
        onLostPointerCapture={() => {
          active.current = false;
          onChange(0, 0);
          releaseClick();
        }}
      >
        <span className="stick-well" aria-hidden />
        <span className="stick-ring" aria-hidden />
        <div
          className="stick-knob"
          style={{
            transform: `translate(calc(-50% + ${value.x * 38}%), calc(-50% + ${-value.y * 38}%))`,
          }}
        >
          <span className="stick-knob-cap" aria-hidden />
          <span className="stick-knob-shine" aria-hidden />
        </div>
      </div>
    </div>
  );
}
