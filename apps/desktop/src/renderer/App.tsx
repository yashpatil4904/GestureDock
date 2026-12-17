import { useEffect, useMemo, useState } from "react";
import type { DesktopSnapshot } from "../shared/types";
import { PairingPanel } from "./components/PairingPanel";
import { RotateDemo } from "./demos/RotateDemo";
import { TimelineDemo } from "./demos/TimelineDemo";
import { useMotionMapped } from "./motion/useMotionMapped";

export function App() {
  const [snapshot, setSnapshot] = useState<DesktopSnapshot | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    void window.gesturedock.getBootstrap().then(setSnapshot);
    const offSnap = window.gesturedock.onSnapshot(setSnapshot);
    const offLog = window.gesturedock.onLog((line) => {
      setLogs((prev) => [`${new Date().toLocaleTimeString()}  ${line}`, ...prev].slice(0, 8));
    });
    return () => {
      offSnap();
      offLog();
    };
  }, []);

  const profileId = snapshot?.profileId ?? "demo-3d-rotate";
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

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <div className="brand">GestureDock</div>
          <p className="tagline">Phone sensors → desktop actions</p>
        </div>
        <div className="demo-switch">
          {(snapshot?.profiles ?? []).map((profile) => (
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
      </header>

      <main className="layout">
        <section className="demo-panel">
          <div className="demo-header">
            <h1>{snapshot?.profiles.find((p) => p.id === profileId)?.name ?? "Demo"}</h1>
            <p className="muted">
              {snapshot?.profiles.find((p) => p.id === profileId)?.description ??
                "Connect a phone to begin."}
            </p>
          </div>

          <div className="demo-body">
            {profileId === "demo-timeline" ? (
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
              <span>mapped</span>
              <strong>
                {profileId === "demo-timeline"
                  ? `rate ${timelineRate.toFixed(2)} · fine ${timelineFine.toFixed(2)}`
                  : `x ${rotation.x.toFixed(2)} · y ${rotation.y.toFixed(2)} · z ${rotation.z.toFixed(2)}`}
              </strong>
            </div>
          </div>
        </section>

        <div className="side">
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
