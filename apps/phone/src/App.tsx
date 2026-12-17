import { useEffect, useMemo, useRef, useState } from "react";
import {
  BLENDER_NAV_PROFILE_ID,
  GAMEPAD_PROFILE_ID,
  type PadButtons,
  type PhoneControlMode,
} from "@gesturedock/protocol";
import { PhoneBridge, readQueryParams, type BridgeState } from "./bridge";
import { BlenderMode } from "./controller/BlenderMode";
import { GamepadMode } from "./controller/GamepadMode";
import { GyroMode } from "./controller/GyroMode";
import { emptyButtons } from "./controller/types";
import { WheelMode } from "./controller/WheelMode";
import { isNativeApp, prepareNativeShell } from "./native";
import {
  deviceOrientationToQuat,
  matchQuatHemisphere,
  objectOrientQuat,
  quatToEulerDeg,
  shortestAngle,
  unwrapRelative,
  type Quat,
} from "./orientMath";
import { setSessionKeepAlive } from "./sessionKeepAlive";
import {
  isSensorSecureContext,
  requestOrientationPermission,
  subscribeOrientation,
} from "./sensors";

const PAD_HZ = 50;
const MIN_INTERVAL_MS = 1000 / PAD_HZ;
const IDENTITY_QUAT: Quat = { w: 1, x: 0, y: 0, z: 0 };

export function App() {
  const initial = useMemo(() => readQueryParams(), []);
  const [code, setCode] = useState(initial.code);
  const [wsHost, setWsHost] = useState(initial.ws);
  const [bridgeState, setBridgeState] = useState<BridgeState>("idle");
  const [detail, setDetail] = useState("");
  const [sensorsOn, setSensorsOn] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const [angles, setAngles] = useState({ alpha: 0, beta: 0, gamma: 0 });
  const [mode, setMode] = useState<PhoneControlMode>("blender");
  const [showSettings, setShowSettings] = useState(false);
  const [left, setLeft] = useState({ x: 0, y: 0 });
  const [right, setRight] = useState({ x: 0, y: 0 });
  const [wheel, setWheel] = useState(0);
  const [leftTrigger, setLeftTrigger] = useState(0);
  const [rightTrigger, setRightTrigger] = useState(0);
  const [buttons, setButtons] = useState<PadButtons>(emptyButtons);

  const bridgeRef = useRef<PhoneBridge | null>(null);
  const latestAngles = useRef(angles);
  const lastSentAt = useRef(0);
  const zeroRef = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);
  const zeroQuatRef = useRef<Quat | null>(null);
  const prevQuatRef = useRef<Quat | null>(null);
  const prevRelRef = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);
  const calibrateSeqRef = useRef(0);
  const wantSessionRef = useRef(false);
  const stateRef = useRef({
    mode,
    left,
    right,
    wheel,
    leftTrigger,
    rightTrigger,
    buttons,
    calibrated,
  });

  stateRef.current = {
    mode,
    left,
    right,
    wheel,
    leftTrigger,
    rightTrigger,
    buttons,
    calibrated,
  };
  const linked = bridgeState === "linked";

  useEffect(() => {
    void prepareNativeShell();
    document.documentElement.classList.add("landscape-app");
    const bridge = new PhoneBridge({
      onState: (state, message) => {
        setBridgeState(state);
        if (message) setDetail(message);
        if (state === "linked") {
          wantSessionRef.current = true;
          bridge.setAutoReconnect(true);
          setDetail("Connected — screen can sleep; stays live until Disconnect");
          setShowSettings(false);
          bridge.send({ type: "profile_select", profileId: BLENDER_NAV_PROFILE_ID });
          void (async () => {
            await setSessionKeepAlive(true);
            const permission = await requestOrientationPermission();
            if (permission === "granted" || permission === "prompt") {
              setSensorsOn(true);
            }
          })();
        } else if (state === "idle" || state === "error") {
          // Do NOT clear keep-alive here — sleep often drops the socket briefly.
          // Keep-alive ends only on explicit Disconnect.
          if (message) setDetail(message);
        }
      },
      onMessage: () => undefined,
    });
    bridgeRef.current = bridge;

    if (initial.code) {
      bridge.connect(initial.ws, initial.code);
    }

    return () => {
      document.documentElement.classList.remove("landscape-app");
      wantSessionRef.current = false;
      bridge.setAutoReconnect(false);
      bridge.disconnect();
      void setSessionKeepAlive(false);
    };
  }, [initial.code, initial.ws]);

  useEffect(() => {
    if (!sensorsOn) return;
    return subscribeOrientation((sample) => {
      latestAngles.current = sample;
      setAngles(sample);
    });
  }, [sensorsOn]);

  // Warn before closing/leaving the tab while connected (browser only)
  useEffect(() => {
    if (!wantSessionRef.current && !linked) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!wantSessionRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [linked]);

  useEffect(() => {
    if (!linked) return;

    const id = window.setInterval(() => {
      const now = performance.now();
      if (now - lastSentAt.current < MIN_INTERVAL_MS) return;
      lastSentAt.current = now;

      const s = stateRef.current;
      const zero = zeroRef.current;
      const sample = latestAngles.current;
      const rawRel = zero
        ? {
            alpha: shortestAngle(sample.alpha - zero.alpha),
            beta: sample.beta - zero.beta,
            gamma: sample.gamma - zero.gamma,
          }
        : { alpha: 0, beta: 0, gamma: 0 };
      // Keep axes as before (X←β Y←γ Z←α); unwrap only to reduce ±360 snaps
      const rel = zero ? unwrapRelative(rawRel, prevRelRef.current) : rawRel;
      if (zero) prevRelRef.current = rel;

      if (s.mode === "blender") {
        bridgeRef.current?.send({
          type: "pad_state",
          t: Date.now(),
          mode: "blender",
          leftX: 0,
          leftY: 0,
          rightX: 0,
          rightY: 0,
          leftTrigger: 0,
          rightTrigger: 0,
          buttons: emptyButtons(),
        });
        // Continuous device quat → remapped object axes (tip→X tilt→Y twist→Z)
        const zeroQ = zeroQuatRef.current;
        let q: Quat = IDENTITY_QUAT;
        if (zeroQ) {
          q = matchQuatHemisphere(
            objectOrientQuat(sample.alpha, sample.beta, sample.gamma, zeroQ),
            prevQuatRef.current,
          );
          prevQuatRef.current = q;
        }
        const e = quatToEulerDeg(q);
        bridgeRef.current?.send({
          type: "object_orient",
          t: Date.now(),
          x: e.x,
          y: e.y,
          z: e.z,
          qw: q.w,
          qx: q.x,
          qy: q.y,
          qz: q.z,
          calibrateSeq: calibrateSeqRef.current,
          active: Boolean(zeroQ),
        });
        if (zero) {
          bridgeRef.current?.send({
            type: "motion",
            t: Date.now(),
            alpha: rel.alpha,
            beta: rel.beta,
            gamma: rel.gamma,
          });
        }
        return;
      }

      let leftX = s.left.x;
      let leftY = s.left.y;
      let rightX = s.right.x;
      let rightY = s.right.y;
      const wheelVal = s.wheel;

      // Gyro mode: orientation drives sticks. Gamepad mode: touch only (real pad feel).
      if (s.mode === "gyro") {
        const relG = clamp(rel.gamma, -45, 45) / 45;
        const relB = clamp(rel.beta, -35, 35) / 35;
        leftX = relG;
        rightX = relG * 0.85;
        rightY = -relB;
      }

      if (s.mode === "wheel") {
        leftX = wheelVal;
        leftY = 0;
        rightX = 0;
        rightY = 0;
      }

      bridgeRef.current?.send({
        type: "pad_state",
        t: Date.now(),
        mode: s.mode,
        leftX,
        leftY,
        rightX,
        rightY,
        leftTrigger: s.leftTrigger,
        rightTrigger: s.rightTrigger,
        wheel: wheelVal,
        buttons: s.buttons,
      });
    }, MIN_INTERVAL_MS);

    return () => window.clearInterval(id);
  }, [linked, sensorsOn]);

  async function enableSensors() {
    const permission = await requestOrientationPermission();
    if (permission === "insecure") {
      setDetail("Need HTTPS QR from desktop (iOS Safari).");
      return;
    }
    if (permission === "denied" || permission === "unsupported") {
      setDetail("Sensor permission blocked");
      return;
    }
    setSensorsOn(true);
    if (linked) await setSessionKeepAlive(true);
  }

  function connect() {
    if (!code.trim()) {
      setDetail("Enter pairing code");
      return;
    }
    wantSessionRef.current = true;
    bridgeRef.current?.setAutoReconnect(true);
    bridgeRef.current?.connect(wsHost, code);
  }

  function calibrate() {
    const sample = latestAngles.current;
    zeroRef.current = { ...sample };
    zeroQuatRef.current = deviceOrientationToQuat(sample.alpha, sample.beta, sample.gamma);
    prevQuatRef.current = IDENTITY_QUAT;
    prevRelRef.current = { alpha: 0, beta: 0, gamma: 0 };
    calibrateSeqRef.current += 1;
    setCalibrated(true);
    bridgeRef.current?.send({
      type: "calibrate",
      ...sample,
    });
    bridgeRef.current?.send({
      type: "object_orient",
      t: Date.now(),
      x: 0,
      y: 0,
      z: 0,
      qw: 1,
      qx: 0,
      qy: 0,
      qz: 0,
      calibrateSeq: calibrateSeqRef.current,
      active: true,
    });
    setDetail("Calibrated — this pose is (0,0,0); Blender locks object base here");
  }

  function selectMode(next: PhoneControlMode) {
    setMode(next);
    // Clear held controls when switching layouts
    setLeft({ x: 0, y: 0 });
    setRight({ x: 0, y: 0 });
    setWheel(0);
    setLeftTrigger(0);
    setRightTrigger(0);
    setButtons(emptyButtons());
    if (next === "blender") {
      bridgeRef.current?.send({ type: "profile_select", profileId: BLENDER_NAV_PROFILE_ID });
    } else {
      // Touch pad / gyro / wheel → virtual Xbox output on desktop
      bridgeRef.current?.send({ type: "profile_select", profileId: GAMEPAD_PROFILE_ID });
    }
  }

  function setButton(key: keyof PadButtons, down: boolean) {
    setButtons((prev) => ({ ...prev, [key]: down }));
  }

  const zero = zeroRef.current;
  const zeroQ = zeroQuatRef.current;
  const relative =
    zeroQ != null
      ? (() => {
          const e = quatToEulerDeg(
            objectOrientQuat(angles.alpha, angles.beta, angles.gamma, zeroQ),
          );
          // BlenderMode labels: tip=X→beta slot, tilt=Y→gamma, twist=Z→alpha
          return { alpha: e.z, beta: e.x, gamma: e.y };
        })()
      : zero
        ? unwrapRelative(
            {
              alpha: shortestAngle(angles.alpha - zero.alpha),
              beta: angles.beta - zero.beta,
              gamma: angles.gamma - zero.gamma,
            },
            prevRelRef.current,
          )
        : { alpha: 0, beta: 0, gamma: 0 };
  const steer = clamp(relative.gamma, -45, 45) / 45;
  const lookY = clamp(relative.beta, -35, 35) / 35;

  if (!linked) {
    return (
      <div className="pair-screen">
        <div className="pair-card">
          <div className="brand-mini">GestureDock</div>
          <h1>Connect for Blender</h1>
          {!isSensorSecureContext() ? (
            <p className="warn">Open via desktop HTTPS QR for iOS sensors.</p>
          ) : null}
          <label>
            Code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABCD"
              autoCapitalize="characters"
            />
          </label>
          <label>
            Desktop address
            <input
              value={wsHost}
              onChange={(e) => setWsHost(e.target.value)}
              placeholder="auto from QR"
            />
          </label>
          <div className="pair-actions">
            <button type="button" className="primary" onClick={connect}>
              {bridgeState === "connecting" ? "Connecting…" : "Connect"}
            </button>
            <button type="button" className="secondary" onClick={enableSensors}>
              Enable sensors
            </button>
          </div>
          {detail ? <p className="hint">{detail}</p> : null}
          <p className="hint">
            After connect: Calibrate → Blender GestureDock → Start. Stays live until
            Disconnect (Android: allow notification for background).
            {isNativeApp() ? " Native WS :47832." : null}
          </p>
        </div>
      </div>
    );
  }

  const gamepadOnly = mode === "gamepad";

  return (
    <div className={`fullscreen-controller ${gamepadOnly ? "gamepad-only" : ""}`}>
      {!gamepadOnly ? (
        <div className="hud">
          <div className="mode-tabs">
            {(
              [
                ["blender", "Blender"],
                ["gamepad", "Gamepad"],
                ["wheel", "Wheel"],
                ["gyro", "Gyro"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={mode === id ? "active" : ""}
                onClick={() => selectMode(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="hud-gear" onClick={() => setShowSettings(true)}>
            ⚙
          </button>
          <span className="hud-live">LIVE</span>
        </div>
      ) : null}

      <div className={`controller-fill ${gamepadOnly ? "fill-gamepad" : ""}`}>
        {mode === "blender" ? (
          <BlenderMode
            calibrated={calibrated}
            relative={relative}
            onCalibrate={calibrate}
            onEnableGyro={enableSensors}
            sensorsOn={sensorsOn}
          />
        ) : null}
        {mode === "gamepad" ? (
          <GamepadMode
            left={left}
            right={right}
            buttons={buttons}
            leftTrigger={leftTrigger}
            rightTrigger={rightTrigger}
            onLeft={(x, y) => setLeft({ x, y })}
            onRight={(x, y) => setRight({ x, y })}
            onButton={setButton}
            onTrigger={(side, value) =>
              side === "left" ? setLeftTrigger(value) : setRightTrigger(value)
            }
            onSelectMode={selectMode}
          />
        ) : null}
        {mode === "wheel" ? (
          <WheelMode
            wheel={wheel}
            leftTrigger={leftTrigger}
            rightTrigger={rightTrigger}
            onWheel={setWheel}
            onTrigger={(side, value) =>
              side === "left" ? setLeftTrigger(value) : setRightTrigger(value)
            }
          />
        ) : null}
        {mode === "gyro" ? (
          <GyroMode
            angles={angles}
            steer={steer}
            lookX={steer}
            lookY={-lookY}
            buttons={buttons}
            onButton={setButton}
            onCalibrate={calibrate}
          />
        ) : null}
      </div>

      {showSettings ? (
        <div className="settings-overlay" onClick={() => setShowSettings(false)}>
          <div className="settings-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Session</h2>
            <p className="hint">{detail || "Connected to desktop"}</p>
            <div className="pair-actions">
              <button type="button" className="secondary" onClick={enableSensors}>
                Enable sensors
              </button>
              <button type="button" className="secondary" onClick={calibrate}>
                Calibrate
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  wantSessionRef.current = false;
                  bridgeRef.current?.setAutoReconnect(false);
                  void setSessionKeepAlive(false);
                  bridgeRef.current?.disconnect();
                  setShowSettings(false);
                }}
              >
                Disconnect
              </button>
              <button type="button" className="primary" onClick={() => setShowSettings(false)}>
                Back
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
