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
      <section className="glass pad">
        <h2>Pad</h2>
        <p className="muted">Starting…</p>
      </section>
    );
  }

  const outputHint =
    status.outputMode === "blender-object"
      ? "Blender addon reads /orient — no Arm needed."
      : status.outputMode === "vigem+keys"
        ? "Racing keys on P1: W S Space N."
        : status.connected
          ? "ViGEm Xbox pads for P1 / P2."
          : "Install ViGEmBus for real pads.";

  return (
    <section className="glass pad">
      <div className="panel-head">
        <div>
          <span className="kicker">Output</span>
          <h2>Pad</h2>
        </div>
        <span className={`chip ${status.armed ? "hot" : ""}`}>
          {status.armed ? "Armed" : "Safe"}
        </span>
      </div>

      <p className="muted tiny">{outputHint}</p>
      {status.error ? <p className="err">{status.error}</p> : null}
      {!status.driverOk ? <p className="err">ViGEm driver not ready — install ViGEmBus.</p> : null}

      {status.slots ? (
        <div className="slot-row" aria-label="Player slots">
          {([1, 2] as const).map((n) => {
            const slot = status.slots[n];
            return (
              <span
                key={n}
                className={`slot-chip ${slot.active ? "on" : ""} ${status.focusSlot === n ? "focus" : ""}`}
              >
                P{n}
                {slot.active ? " live" : slot.connected ? " ready" : " empty"}
                {slot.xInputIndex != null ? ` · X${slot.xInputIndex}` : ""}
              </span>
            );
          })}
        </div>
      ) : null}

      <div className="sticks">
        <StickViz x={status.axes.leftX} y={status.axes.leftY} label={`P${status.focusSlot ?? 1} L`} />
        <StickViz x={status.axes.rightX} y={status.axes.rightY} label={`P${status.focusSlot ?? 1} R`} />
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
              ["◀", status.buttons.dpadLeft],
              ["▲", status.buttons.dpadUp],
              ["▼", status.buttons.dpadDown],
              ["▶", status.buttons.dpadRight],
              ["Start", status.buttons.start],
            ] as const
          ).map(([label, on]) => (
            <span key={label} className={`pad-btn-chip ${on ? "on" : ""}`}>
              {label}
            </span>
          ))}
        </div>
      ) : null}

      <label className="sens-label" htmlFor="sens">
        Feel {status.sensitivity.toFixed(2)}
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
        {status.armed ? "Disarm output" : "Arm output"}
      </button>

      <p className="hint-mini">Ctrl+Shift+G arms · Gamepad auto-arms</p>
    </section>
  );
}
