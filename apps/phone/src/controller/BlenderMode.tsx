interface BlenderModeProps {
  calibrated: boolean;
  relative: { alpha: number; beta: number; gamma: number };
  onCalibrate: () => void;
  onEnableGyro: () => void;
  sensorsOn: boolean;
}

export function BlenderMode({
  calibrated,
  relative,
  onCalibrate,
  onEnableGyro,
  sensorsOn,
}: BlenderModeProps) {
  // Preview matches Blender object mapping: X←beta, Y←gamma, Z←alpha
  const rotX = relative.beta;
  const rotY = relative.gamma;
  const rotZ = relative.alpha;

  return (
    <div className="mode-blender">
      <div className="blender-stage">
        <div className="blender-gizmo">
          <div className="gizmo-ring" />
          <div
            className="gizmo-phone"
            style={{
              transform: `rotateZ(${rotZ}deg) rotateY(${rotY}deg) rotateX(${rotX}deg)`,
            }}
          />
          <div
            className="gizmo-dot"
            style={{
              transform: `translate(${clamp(rotY / 45, -1, 1) * 42}%, ${
                -clamp(rotX / 35, -1, 1) * 42
              }%)`,
            }}
          />
        </div>

        <div className="blender-copy">
          <h1>Object 3D</h1>
          <p>
            Hold the phone in your neutral grip and tap <strong>Calibrate</strong>. That pose is{" "}
            <strong>(0, 0, 0)</strong> — the object keeps its current rotation as the base.
          </p>
          <ul>
            <li>Tip forward / back → rotate object X (pitch)</li>
            <li>Tilt left / right → rotate object Y (roll)</li>
            <li>Twist → rotate object Z (yaw)</li>
          </ul>
          <p className="hint">
            On the PC: install the GestureDock Blender addon, select an object, then{" "}
            <strong>Start Phone → Object</strong> in the GestureDock sidebar.
          </p>
        </div>
      </div>

      <div className="blender-side">
        <div className="blender-readout">
          <div>
            <span>X (tip)</span>
            <strong>{relative.beta.toFixed(1)}°</strong>
          </div>
          <div>
            <span>Y (tilt)</span>
            <strong>{relative.gamma.toFixed(1)}°</strong>
          </div>
          <div>
            <span>Z (twist)</span>
            <strong>{relative.alpha.toFixed(1)}°</strong>
          </div>
        </div>

        {!sensorsOn ? (
          <button type="button" className="primary big" onClick={onEnableGyro}>
            Enable sensors
          </button>
        ) : (
          <button type="button" className="primary big" onClick={onCalibrate}>
            {calibrated ? "Recalibrate" : "Calibrate"}
          </button>
        )}

        <div className={`calib-pill ${calibrated ? "ok" : ""}`}>
          {calibrated ? "(0,0,0) locked" : "Not calibrated"}
        </div>
      </div>
    </div>
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
