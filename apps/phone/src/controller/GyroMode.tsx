import type { PadButtons } from "@gesturedock/protocol";
import { HoldButton } from "./HoldButton";

interface GyroModeProps {
  angles: { alpha: number; beta: number; gamma: number };
  steer: number;
  lookX: number;
  lookY: number;
  buttons: PadButtons;
  leftTrigger: number;
  rightTrigger: number;
  onButton: (key: keyof PadButtons, down: boolean) => void;
  onTrigger: (side: "left" | "right", value: number) => void;
  onCalibrate: () => void;
}

export function GyroMode({
  angles,
  steer,
  lookX,
  lookY,
  buttons,
  leftTrigger,
  rightTrigger,
  onButton,
  onTrigger,
  onCalibrate,
}: GyroModeProps) {
  return (
    <div className="mode-gyro" onContextMenu={(e) => e.preventDefault()}>
      <div className="gyro-side">
        <FullPedal
          className="pedal brake"
          label="BRAKE"
          active={leftTrigger > 0.5}
          onChange={(d) => onTrigger("left", d ? 1 : 0)}
        />
      </div>

      <div className="gyro-visual">
        <div className="horizon" style={{ transform: `rotate(${-steer * 35}deg)` }}>
          <div className="horizon-line" />
          <div
            className="look-dot"
            style={{
              transform: `translate(${lookX * 40}%, ${-lookY * 40}%)`,
            }}
          />
        </div>
        <p className="gyro-hint">Tilt to steer (A/D) · hold GAS · ZERO first</p>
        <div className="gyro-readout">
          steer {(steer * 100).toFixed(0)}% · β {angles.beta.toFixed(0)}° · γ {angles.gamma.toFixed(0)}°
        </div>
        <div className="gyro-extra">
          <HoldButton
            className="wheel-handbrake"
            label="HANDBRAKE"
            active={buttons.a}
            onChange={(d) => onButton("a", d)}
          />
          <HoldButton
            className="wheel-nitro"
            label="NITRO"
            active={buttons.b}
            onChange={(d) => onButton("b", d)}
          />
          <button type="button" className="hold-btn menu" onClick={onCalibrate}>
            ZERO
          </button>
        </div>
      </div>

      <div className="gyro-side">
        <FullPedal
          className="pedal gas"
          label="GAS"
          active={rightTrigger > 0.5}
          onChange={(d) => onTrigger("right", d ? 1 : 0)}
        />
      </div>
    </div>
  );
}

function FullPedal({
  className,
  label,
  active,
  onChange,
}: {
  className: string;
  label: string;
  active: boolean;
  onChange: (down: boolean) => void;
}) {
  return (
    <button
      type="button"
      className={`hold-btn ${className} ${active ? "active" : ""}`}
      aria-label={label}
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        window.getSelection()?.removeAllRanges();
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
      onLostPointerCapture={() => onChange(false)}
    >
      <span className="hold-btn-label pedal-label" aria-hidden>
        {label}
      </span>
      <i className="pedal-fill" style={{ height: active ? "100%" : "0%" }} aria-hidden />
    </button>
  );
}
