import { useCallback, useRef } from "react";

interface AnalogStickProps {
  label?: string;
  value: { x: number; y: number };
  onChange: (x: number, y: number) => void;
}

export function AnalogStick({ label, value, onChange }: AnalogStickProps) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef(false);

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

  return (
    <div className="stick-wrap">
      {label ? <span className="ctrl-label">{label}</span> : null}
      <div
        className="stick-base"
        ref={ref}
        onPointerDown={(e) => {
          active.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromEvent(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!active.current) return;
          updateFromEvent(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          active.current = false;
          onChange(0, 0);
        }}
        onPointerCancel={() => {
          active.current = false;
          onChange(0, 0);
        }}
      >
        <div
          className="stick-knob"
          style={{
            transform: `translate(calc(-50% + ${value.x * 42}%), calc(-50% + ${-value.y * 42}%))`,
          }}
        />
      </div>
    </div>
  );
}
