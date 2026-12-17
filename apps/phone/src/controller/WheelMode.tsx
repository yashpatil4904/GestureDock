import { useRef } from "react";
import { HoldButton } from "./HoldButton";

interface WheelModeProps {
  wheel: number;
  leftTrigger: number;
  rightTrigger: number;
  onWheel: (value: number) => void;
  onTrigger: (side: "left" | "right", value: number) => void;
  onGear?: (dir: -1 | 1) => void;
}

export function WheelMode({
  wheel,
  leftTrigger,
  rightTrigger,
  onWheel,
  onTrigger,
}: WheelModeProps) {
  const dragging = useRef(false);
  const startX = useRef(0);
  const startWheel = useRef(0);

  const deg = wheel * 90;

  return (
    <div className="mode-wheel">
      <div className="wheel-side">
        <HoldButton
          className={`pedal brake ${leftTrigger > 0.5 ? "active" : ""}`}
          label="BRAKE"
          onChange={(d) => onTrigger("left", d ? 1 : 0)}
        />
      </div>

      <div className="wheel-center">
        <div
          className="steering-wheel"
          style={{ transform: `rotate(${deg}deg)` }}
          onPointerDown={(e) => {
            dragging.current = true;
            startX.current = e.clientX;
            startWheel.current = wheel;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragging.current) return;
            const delta = (e.clientX - startX.current) / 140;
            const next = Math.max(-1, Math.min(1, startWheel.current + delta));
            onWheel(next);
          }}
          onPointerUp={() => {
            dragging.current = false;
            onWheel(0);
          }}
          onPointerCancel={() => {
            dragging.current = false;
            onWheel(0);
          }}
        >
          <div className="wheel-rim">
            <span className="wheel-hub" />
            <span className="wheel-spoke s1" />
            <span className="wheel-spoke s2" />
            <span className="wheel-spoke s3" />
          </div>
        </div>
        <div className="gear-row">
          <span className="gear-pill">GEAR</span>
        </div>
      </div>

      <div className="wheel-side">
        <HoldButton
          className={`pedal gas ${rightTrigger > 0.5 ? "active" : ""}`}
          label="GAS"
          onChange={(d) => onTrigger("right", d ? 1 : 0)}
        />
      </div>
    </div>
  );
}
