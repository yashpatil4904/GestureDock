import { useEffect, useMemo, useState } from "react";
import type { ControllerStatusView, DesktopSnapshot } from "../shared/types";
import { ControllerPanel } from "./components/ControllerPanel";
import { PairingPanel } from "./components/PairingPanel";
import { RotateDemo } from "./demos/RotateDemo";
import { TimelineDemo } from "./demos/TimelineDemo";
import { useMotionMapped } from "./motion/useMotionMapped";

export function App() {
  const [snapshot, setSnapshot] = useState<DesktopSnapshot | null>(null);
  const [controller, setController] = useState<ControllerStatusView | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    void window.gesturedock.getBootstrap().then((boot) => {
      setSnapshot(boot);
      setController(boot.controller);
    });
    const offSnap = window.gesturedock.onSnapshot(setSnapshot);
    const offCtrl = window.gesturedock.onController(setController);
    const offLog = window.gesturedock.onLog((line) => {
      setLogs((prev) => [`${new Date().toLocaleTimeString()}  ${line}`, ...prev].slice(0, 10));
    });
    return () => {
      offSnap();
      offCtrl();
      offLog();
    };
  }, []);

  const profileId = snapshot?.profileId ?? "ctrl-blender-nav";
  const active = snapshot?.profiles.find((p) => p.id === profileId);
  const isController = active?.category === "controller";
  const { mapped, raw } = useMotionMapped(profileId);

  const rotation = useMemo(
    () => ({
      x: mapped["model.rotation.x"] ?? 0,
      y: mapped["model.rotation.y"] ?? 0,
      z: mapped["model.rotation.z"] ?? 0,
    }),
    [mapped],
  );

  const timelineRate = mapped["timeline.rate"] ?? 0;
  const timelineFine = mapped["timeline.fine"] ?? 0;

  const controllerProfiles = (snapshot?.profiles ?? []).filter((p) => p.category === "controller");
  const demoProfiles = (snapshot?.profiles ?? []).filter((p) => p.category === "demo");

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <div className="brand">GestureDock</div>
          <p className="tagline">Phone → 3D controller for Blender, games, and more</p>
        </div>
      </header>

      <div className="profile-rows">
        <div className="profile-row">
          <span className="row-label">Controller</span>
          <div className="demo-switch">
            {controllerProfiles.map((profile) => (
              <button
                key={profile.id}
                type="button"
                className={profile.id === profileId ? "active" : ""}
                onClick={() => void window.gesturedock.setProfile(profile.id)}
              >
                {profile.name}
              </button>
            ))}
          </div>
        </div>
        <div className="profile-row">
          <span className="row-label">Demos</span>
          <div className="demo-switch">
            {demoProfiles.map((profile) => (
              <button
                key={profile.id}
                type="button"
                className={profile.id === profileId ? "active" : ""}
                onClick={() => void window.gesturedock.setProfile(profile.id)}
              >
                {profile.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="layout">
        <section className="demo-panel">
          <div className="demo-header">
            <h1>{active?.name ?? "Controller"}</h1>
            <p className="muted">{active?.description ?? "Connect a phone to begin."}</p>
          </div>

          <div className="demo-body">
            {isController ? (
              <div className="controller-stage">
                <p>
                  {profileId === "ctrl-blender-nav"
                    ? "Phone orientation is live on http://127.0.0.1:47832/orient — start the GestureDock Blender addon to drive the active object."
                    : controller?.armed
                      ? "Armed — phone drives the focused Windows app."
                      : "Arm OS control to send motion outside GestureDock."}
                </p>
                <ul>
                  <li>
                    <strong>Blender Object</strong> — phone axes map 1:1 to object Euler XYZ after
                    Calibrate
                  </li>
                  <li>
                    Install addon from <code>addons/gesturedock_blender</code> · select object · Start
                  </li>
                  <li>Calibrate on phone = (0,0,0) relative zero · gamepad modes still available</li>
                </ul>
              </div>
            ) : profileId === "demo-timeline" ? (
              <TimelineDemo rate={timelineRate} fine={timelineFine} />
            ) : (
              <RotateDemo rotation={rotation} />
            )}
          </div>

          <div className="telemetry">
            <div>
              <span>raw α β γ</span>
              <strong>
                {raw
                  ? `${raw.alpha.toFixed(1)}°  ${raw.beta.toFixed(1)}°  ${raw.gamma.toFixed(1)}°`
                  : "—"}
              </strong>
            </div>
            <div>
              <span>{isController ? "pad L / R" : "mapped"}</span>
              <strong>
                {profileId === "ctrl-blender-nav"
                  ? `obj X ${(mapped["object.orient.x"] ?? 0).toFixed(1)}° · Y ${(mapped["object.orient.y"] ?? 0).toFixed(1)}° · Z ${(mapped["object.orient.z"] ?? 0).toFixed(1)}°`
                  : isController && controller
                    ? `L ${controller.axes.leftX.toFixed(2)},${controller.axes.leftY.toFixed(2)} · R ${controller.axes.rightX.toFixed(2)},${controller.axes.rightY.toFixed(2)}`
                    : profileId === "demo-timeline"
                      ? `rate ${timelineRate.toFixed(2)} · fine ${timelineFine.toFixed(2)}`
                      : `x ${rotation.x.toFixed(2)} · y ${rotation.y.toFixed(2)} · z ${rotation.z.toFixed(2)}`}
              </strong>
            </div>
          </div>
        </section>

        <div className="side">
          <ControllerPanel
            status={controller}
            isControllerProfile={!!isController}
            onArm={(armed) => void window.gesturedock.setArmed(armed)}
            onSensitivity={(value) => void window.gesturedock.setSensitivity(value)}
          />
          <PairingPanel
            snapshot={snapshot}
            onRotateCode={() => void window.gesturedock.rotateCode()}
          />
          <aside className="panel log-panel">
            <h2>Bridge log</h2>
            <ul>
              {logs.length === 0 ? <li className="muted">No events yet</li> : null}
              {logs.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </aside>
        </div>
      </main>
    </div>
  );
}
