import { useEffect, useMemo, useState } from "react";
import type { ControllerStatusView, DesktopSnapshot } from "../shared/types";
import { ControllerPanel } from "./components/ControllerPanel";
import { GlowCursor } from "./components/GlowCursor";
import { LiveStage } from "./components/LiveStage";
import { PairingPanel } from "./components/PairingPanel";
import markUrl from "./mark.svg";

const PREVIEW_SNAPSHOT: DesktopSnapshot = {
  port: 47831,
  cleartextPort: 47832,
  code: "K7QM",
  profileId: "ctrl-blender-nav",
  linked: false,
  clientCount: 0,
  slots: { 1: false, 2: false },
  lanIp: "192.168.0.128",
  phoneUrl: "http://192.168.0.128:47832/?code=K7QM",
  phoneHttpsUrl: "https://192.168.0.128:47831/?code=K7QM",
  nativeWsUrl: "ws://192.168.0.128:47832/bridge",
  cloudPhoneUrl: "https://main.duunjfmqs2wdv.amplifyapp.com/?code=K7QM",
  cloudWsUrl: "wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod",
  cloudLinked: true,
  cloudError: null,
  profiles: [],
};

const PREVIEW_CONTROLLER: ControllerStatusView = {
  driverOk: true,
  connected: true,
  armed: false,
  error: null,
  axes: {
    leftX: 0.12,
    leftY: -0.08,
    rightX: 0,
    rightY: 0.2,
    leftTrigger: 0,
    rightTrigger: 0.35,
  },
  buttons: {
    a: false,
    b: false,
    x: false,
    y: false,
    lb: false,
    rb: false,
    ls: false,
    rs: false,
    start: false,
    back: false,
    dpadUp: false,
    dpadDown: false,
    dpadLeft: false,
    dpadRight: false,
  },
  outputMode: "vigem",
  sensitivity: 1,
  profileId: "ctrl-game-steer",
  phoneMode: null,
  blenderOrbiting: false,
  focusSlot: 1,
  slots: {
    1: {
      connected: false,
      armed: false,
      active: false,
      axes: {
        leftX: 0,
        leftY: 0,
        rightX: 0,
        rightY: 0,
        leftTrigger: 0,
        rightTrigger: 0,
      },
      buttons: {
        a: false,
        b: false,
        x: false,
        y: false,
        lb: false,
        rb: false,
        ls: false,
        rs: false,
        start: false,
        back: false,
        dpadUp: false,
        dpadDown: false,
        dpadLeft: false,
        dpadRight: false,
      },
      phoneMode: null,
      xInputIndex: 0,
    },
    2: {
      connected: false,
      armed: false,
      active: false,
      axes: {
        leftX: 0,
        leftY: 0,
        rightX: 0,
        rightY: 0,
        leftTrigger: 0,
        rightTrigger: 0,
      },
      buttons: {
        a: false,
        b: false,
        x: false,
        y: false,
        lb: false,
        rb: false,
        ls: false,
        rs: false,
        start: false,
        back: false,
        dpadUp: false,
        dpadDown: false,
        dpadLeft: false,
        dpadRight: false,
      },
      phoneMode: null,
      xInputIndex: null,
    },
  },
};

export function App() {
  const [snapshot, setSnapshot] = useState<DesktopSnapshot | null>(null);
  const [controller, setController] = useState<ControllerStatusView | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    const api = window.gesturedock;
    if (!api) {
      setPreview(true);
      setSnapshot(PREVIEW_SNAPSHOT);
      setController(PREVIEW_CONTROLLER);
      setLogs(["preview  UI preview — Electron bridge not attached"]);
      return;
    }
    void api.getBootstrap().then((boot) => {
      setSnapshot(boot);
      setController(boot.controller);
    });
    const offSnap = api.onSnapshot(setSnapshot);
    const offCtrl = api.onController(setController);
    const offLog = api.onLog((line) => {
      setLogs((prev) => [`${new Date().toLocaleTimeString()}  ${line}`, ...prev].slice(0, 12));
    });
    return () => {
      offSnap();
      offCtrl();
      offLog();
    };
  }, []);

  const linked = Boolean(snapshot?.linked);
  const phoneMode = controller?.phoneMode ?? null;
  const slots = snapshot?.slots ?? { 1: false, 2: false };

  const simSlot = (slot: 1 | 2) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      const nextSlots = { ...prev.slots, [slot]: !prev.slots[slot] };
      const clientCount = Number(nextSlots[1]) + Number(nextSlots[2]);
      return { ...prev, slots: nextSlots, linked: clientCount > 0, clientCount };
    });
    setController((prev) => {
      if (!prev) return prev;
      const connected = !prev.slots[slot].connected;
      return {
        ...prev,
        phoneMode: connected ? "gamepad" : prev.slots[slot === 1 ? 2 : 1].phoneMode,
        slots: {
          ...prev.slots,
          [slot]: {
            ...prev.slots[slot],
            connected,
            phoneMode: connected ? (slot === 1 ? "gamepad" : "wheel") : null,
          },
        },
      };
    });
  };
  const statusLine = useMemo(() => {
    if (!snapshot) return "Booting the dock…";
    if (linked) return `${snapshot.clientCount} phone${snapshot.clientCount === 1 ? "" : "s"} locked in`;
    return "Scan the QR or drop the room code on a phone";
  }, [linked, snapshot]);

  return (
    <div className="shell">
      <GlowCursor />
      <div className="aurora" aria-hidden />
      <div className="grain" aria-hidden />
      <header className="topbar">
        <div className="brand-lockup">
          <img className="mark" src={markUrl} alt="" />
          <div>
            <div className="brand">GestureDock</div>
            <p className="tagline">{statusLine}</p>
          </div>
        </div>
        <div className="top-pills">
          <span className={`chip ${linked ? "on" : ""}`}>{linked ? "LAN live" : "LAN idle"}</span>
          <span className={`chip ${snapshot?.cloudLinked ? "on" : ""}`}>
            {snapshot?.cloudLinked ? "Cloud linked" : "Cloud wait"}
          </span>
          <span className={`chip ${controller?.armed ? "hot" : ""}`}>
            {controller?.armed ? "Output armed" : "Output safe"}
          </span>
          {preview ? (
            <>
              <button type="button" className="ghost compact" onClick={() => simSlot(1)}>
                {slots[1] ? "Drop P1" : "Sim P1"}
              </button>
              <button type="button" className="ghost compact" onClick={() => simSlot(2)}>
                {slots[2] ? "Drop P2" : "Sim P2"}
              </button>
            </>
          ) : null}
          <button type="button" className="ghost compact" onClick={() => setShowLog((v) => !v)}>
            {showLog ? "Hide log" : "Log"}
          </button>
        </div>
      </header>

      <main className="layout">
        <LiveStage controller={controller} linked={linked} phoneMode={phoneMode} slots={slots} />

        <aside className="dock">
          <PairingPanel
            snapshot={snapshot}
            onRotateCode={() => {
              if (window.gesturedock) void window.gesturedock.rotateCode();
            }}
          />
          <ControllerPanel
            status={controller}
            isControllerProfile
            onArm={(armed) => {
              if (window.gesturedock) {
                void window.gesturedock.setArmed(armed);
                return;
              }
              setController((prev) => (prev ? { ...prev, armed } : prev));
            }}
            onSensitivity={(value) => {
              if (window.gesturedock) {
                void window.gesturedock.setSensitivity(value);
                return;
              }
              setController((prev) => (prev ? { ...prev, sensitivity: value } : prev));
            }}
          />
        </aside>
      </main>

      {showLog ? (
        <aside className="log-drawer">
          <div className="panel-head">
            <h2>Bridge</h2>
            <button type="button" className="ghost compact" onClick={() => setShowLog(false)}>
              Close
            </button>
          </div>
          <ul>
            {logs.length === 0 ? <li className="muted">No events yet</li> : null}
            {logs.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}
