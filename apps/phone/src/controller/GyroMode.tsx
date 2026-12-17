import { HoldButton } from "./HoldButton";
import type { PadButtons } from "@gesturedock/protocol";

interface GyroModeProps {
  angles: { alpha: number; beta: number; gamma: number };
  steer: number;
  lookX: number;
  lookY: number;
  buttons: PadButtons;
  onButton: (key: keyof PadButtons, down: boolean) => void;
  onCalibrate: () => void;
}

export function GyroMode({
  angles,
  steer,
  lookX,
  lookY,
  buttons,
  onButton,
  onCalibrate,
}: GyroModeProps) {
  return (
    <div className="mode-gyro">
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
        <p className="gyro-hint">Hold phone landscape · tilt to steer · tip to look</p>
        <div className="gyro-readout">
          β {angles.beta.toFixed(0)}° · γ {angles.gamma.toFixed(0)}°
        </div>
      </div>

      <div className="gyro-actions">
        <HoldButton
          className="face a"
          label="A"
          active={buttons.a}
          onChange={(d) => onButton("a", d)}
        />
        <HoldButton
          className="face b"
          label="B"
          active={buttons.b}
          onChange={(d) => onButton("b", d)}
        />
        <button type="button" className="hold-btn menu" onClick={onCalibrate}>
          ZERO
        </button>
      </div>
    </div>
  );
}
