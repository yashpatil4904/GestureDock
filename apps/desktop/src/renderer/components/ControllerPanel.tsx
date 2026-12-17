import type { ControllerStatusView } from "../../shared/types";
import { StickViz } from "./StickViz";

interface ControllerPanelProps {
  status: ControllerStatusView | null;
  isControllerProfile: boolean;
  onArm: (armed: boolean) => void;
  onSensitivity: (value: number) => void;
}

export function ControllerPanel({
  status,
  isControllerProfile,
  onArm,
  onSensitivity,
}: ControllerPanelProps) {
  if (!status) {
    return (
      <aside className="panel">
        <h2>3D Controller</h2>
        <p className="muted">Starting…</p>
      </aside>
    );
  }

  return (
    <aside className="panel controller-panel">
      <div className="panel-head">
        <h2>3D Controller</h2>
        <span className={`link-pill ${status.armed ? "on" : ""}`}>
          {status.armed ? "Armed" : "Safe"}
        </span>
      </div>

      <p className="muted">
        {status.outputMode === "blender-object"
          ? "Streaming object orientation to /orient — start the GestureDock Blender addon (no Arm needed)."
          : status.outputMode === "vigem+keys"
            ? "Racing keys: tilt/stick→A/D · GAS=W · BRAKE=S · HANDBRAKE=Space · NITRO=N. Click the game."
            : status.connected
              ? "ViGEm virtual Xbox pad connected — buttons + sticks feed games."
              : "Gamepad fallback: mouse look + WASD/keys when armed."}
      </p>

      <div className="sticks">
        <StickViz x={status.axes.leftX} y={status.axes.leftY} label="Left stick" />
        <StickViz x={status.axes.rightX} y={status.axes.rightY} label="Right stick" />
      </div>

      <div className="trigger-bars">
        <div>
          <span>LT</span>
          <div className="bar">
            <i style={{ width: `${status.axes.leftTrigger * 100}%` }} />
          </div>
        </div>
        <div>
          <span>RT</span>
          <div className="bar">
            <i style={{ width: `${status.axes.rightTrigger * 100}%` }} />
          </div>
        </div>
      </div>

      {status.buttons ? (
        <div className="pad-btn-row" aria-label="Button activity">
          {(
            [
              ["A", status.buttons.a],
              ["B", status.buttons.b],
              ["X", status.buttons.x],
              ["Y", status.buttons.y],
              ["LB", status.buttons.lb],
              ["RB", status.buttons.rb],
              ["LT", status.axes.leftTrigger > 0.5],
              ["RT", status.axes.rightTrigger > 0.5],
              ["◀", status.buttons.dpadLeft],
              ["▲", status.buttons.dpadUp],
              ["▼", status.buttons.dpadDown],
              ["▶", status.buttons.dpadRight],
              ["Back", status.buttons.back],
              ["Start", status.buttons.start],
              ["LS", status.buttons.ls],
              ["RS", status.buttons.rs],
            ] as const
          ).map(([label, on]) => (
            <span key={label} className={`pad-btn-chip ${on ? "on" : ""}`}>
              {label}
            </span>
          ))}
        </div>
      ) : null}

      <label className="sens-label" htmlFor="sens">
        Sensitivity {status.sensitivity.toFixed(2)}
      </label>
      <input
        id="sens"
        type="range"
        min={0.2}
        max={2.5}
        step={0.05}
        value={status.sensitivity}
        onChange={(e) => onSensitivity(Number(e.target.value))}
      />

      <button
        type="button"
        className={status.armed ? "arm danger" : "arm"}
        disabled={!isControllerProfile}
        onClick={() => onArm(!status.armed)}
      >
        {status.armed ? "Disarm" : "Arm OS control"}
      </button>

      <p className="hint-mini">
        Output: <strong>{status.outputMode}</strong>
        {status.phoneMode ? (
          <>
            {" "}
            · Phone: <strong>{status.phoneMode}</strong>
          </>
        ) : null}{" "}
        · Switching phone to Gamepad auto-arms · Hotkey Ctrl+Shift+G · Test at gamepad-tester.com
      </p>
    </aside>
  );
}
