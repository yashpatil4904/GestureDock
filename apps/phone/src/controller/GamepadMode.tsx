import type { PadButtons } from "@gesturedock/protocol";
import { AnalogStick } from "./AnalogStick";
import { HoldButton } from "./HoldButton";

interface GamepadModeProps {
  left: { x: number; y: number };
  right: { x: number; y: number };
  buttons: PadButtons;
  leftTrigger: number;
  rightTrigger: number;
  onLeft: (x: number, y: number) => void;
  onRight: (x: number, y: number) => void;
  onButton: (key: keyof PadButtons, down: boolean) => void;
  onTrigger: (side: "left" | "right", value: number) => void;
}

export function GamepadMode({
  left,
  right,
  buttons,
  leftTrigger,
  rightTrigger,
  onLeft,
  onRight,
  onButton,
  onTrigger,
}: GamepadModeProps) {
  return (
    <div className="mode-gamepad">
      <div className="gp-left">
        <div className="shoulder-row">
          <HoldButton
            className="shoulder"
            label="LB"
            active={buttons.lb}
            onChange={(d) => onButton("lb", d)}
          />
          <HoldButton
            className={`trigger ${leftTrigger > 0.5 ? "active" : ""}`}
            label="LT"
            onChange={(d) => onTrigger("left", d ? 1 : 0)}
          />
        </div>
        <AnalogStick value={left} onChange={onLeft} />
        <div className="dpad">
          <HoldButton
            className="dpad-up"
            label="▲"
            active={buttons.dpadUp}
            onChange={(d) => onButton("dpadUp", d)}
          />
          <HoldButton
            className="dpad-left"
            label="◀"
            active={buttons.dpadLeft}
            onChange={(d) => onButton("dpadLeft", d)}
          />
          <HoldButton
            className="dpad-right"
            label="▶"
            active={buttons.dpadRight}
            onChange={(d) => onButton("dpadRight", d)}
          />
          <HoldButton
            className="dpad-down"
            label="▼"
            active={buttons.dpadDown}
            onChange={(d) => onButton("dpadDown", d)}
          />
        </div>
      </div>

      <div className="gp-center">
        <div className="menu-row">
          <HoldButton
            className="menu"
            label="⧉"
            active={buttons.back}
            onChange={(d) => onButton("back", d)}
          />
          <span className="gyro-badge">GYRO LOOK</span>
          <HoldButton
            className="menu"
            label="☰"
            active={buttons.start}
            onChange={(d) => onButton("start", d)}
          />
        </div>
      </div>

      <div className="gp-right">
        <div className="shoulder-row">
          <HoldButton
            className={`trigger ${rightTrigger > 0.5 ? "active" : ""}`}
            label="RT"
            onChange={(d) => onTrigger("right", d ? 1 : 0)}
          />
          <HoldButton
            className="shoulder"
            label="RB"
            active={buttons.rb}
            onChange={(d) => onButton("rb", d)}
          />
        </div>
        <div className="face-btns">
          <HoldButton
            className="face y"
            label="Y"
            active={buttons.y}
            onChange={(d) => onButton("y", d)}
          />
          <HoldButton
            className="face x"
            label="X"
            active={buttons.x}
            onChange={(d) => onButton("x", d)}
          />
          <HoldButton
            className="face b"
            label="B"
            active={buttons.b}
            onChange={(d) => onButton("b", d)}
          />
          <HoldButton
            className="face a"
            label="A"
            active={buttons.a}
            onChange={(d) => onButton("a", d)}
          />
        </div>
        <AnalogStick value={right} onChange={onRight} />
      </div>
    </div>
  );
}
