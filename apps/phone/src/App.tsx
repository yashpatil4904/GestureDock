import { useEffect, useMemo, useRef, useState } from "react";
import type { PadButtons, PhoneControlMode } from "@gesturedock/protocol";
import { PhoneBridge, readQueryParams, type BridgeState } from "./bridge";
import { GamepadMode } from "./controller/GamepadMode";
import { GyroMode } from "./controller/GyroMode";
import { emptyButtons } from "./controller/types";
import { WheelMode } from "./controller/WheelMode";
import { isNativeApp, prepareNativeShell, setKeepAwake } from "./native";
import {
  isSensorSecureContext,
  requestOrientationPermission,
  subscribeOrientation,
} from "./sensors";

const PAD_HZ = 50;
const MIN_INTERVAL_MS = 1000 / PAD_HZ;

export function App() {
  const initial = useMemo(() => readQueryParams(), []);
  const [code, setCode] = useState(initial.code);
  const [wsHost, setWsHost] = useState(initial.ws);
  const [bridgeState, setBridgeState] = useState<BridgeState>("idle");
  const [detail, setDetail] = useState("");
  const [sensorsOn, setSensorsOn] = useState(false);
  const [angles, setAngles] = useState({ alpha: 0, beta: 0, gamma: 0 });
  const [mode, setMode] = useState<PhoneControlMode>("gamepad");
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
  const stateRef = useRef({
    mode,
    left,
    right,
    wheel,
    leftTrigger,
    rightTrigger,
    buttons,
  });

  stateRef.current = { mode, left, right, wheel, leftTrigger, rightTrigger, buttons };
  const linked = bridgeState === "linked";

  useEffect(() => {
    void prepareNativeShell();
    document.documentElement.classList.add("landscape-app");
    const bridge = new PhoneBridge({
      onState: (state, message) => {
        setBridgeState(state);
        if (message) setDetail(message);
        if (state === "linked") {
          setDetail("");
          setShowSettings(false);
          void (async () => {
            const permission = await requestOrientationPermission();
            if (permission === "granted" || permission === "prompt") {
              zeroRef.current = null;
              setSensorsOn(true);
              await setKeepAwake(true);
            }
          })();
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
      bridge.disconnect();
      void setKeepAwake(false);
    };
  }, [initial.code, initial.ws]);

  useEffect(() => {
    if (!sensorsOn) return;
    return subscribeOrientation((sample) => {
      latestAngles.current = sample;
      setAngles(sample);
      if (!zeroRef.current) zeroRef.current = { ...sample };
    });
  }, [sensorsOn]);

  useEffect(() => {
    if (!linked) return;

    const id = window.setInterval(() => {
      const now = performance.now();
      if (now - lastSentAt.current < MIN_INTERVAL_MS) return;
      lastSentAt.current = now;

      const s = stateRef.current;
      let leftX = s.left.x;
      let leftY = s.left.y;
      let rightX = s.right.x;
      let rightY = s.right.y;
      const wheelVal = s.wheel;

      if (s.mode === "gyro" || s.mode === "gamepad") {
        const zero = zeroRef.current ?? latestAngles.current;
        const relG = clamp(latestAngles.current.gamma - zero.gamma, -45, 45) / 45;
        const relB = clamp(latestAngles.current.beta - zero.beta, -35, 35) / 35;
        if (s.mode === "gyro") {
          leftX = relG;
          rightX = relG * 0.85;
          rightY = -relB;
        } else if (Math.hypot(rightX, rightY) < 0.15 && sensorsOn) {
          rightX = relG * 0.7;
          rightY = -relB * 0.7;
        }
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
    zeroRef.current = null;
    setSensorsOn(true);
    await setKeepAwake(true);
  }

  function connect() {
    if (!code.trim()) {
      setDetail("Enter pairing code");
      return;
    }
    bridgeRef.current?.connect(wsHost, code);
  }

  function calibrate() {
    zeroRef.current = { ...latestAngles.current };
  }

  function setButton(key: keyof PadButtons, down: boolean) {
    setButtons((prev) => ({ ...prev, [key]: down }));
  }

  const zero = zeroRef.current ?? angles;
  const steer = clamp(angles.gamma - zero.gamma, -45, 45) / 45;
  const lookY = clamp(angles.beta - zero.beta, -35, 35) / 35;

  // Full-screen pair gate until linked
  if (!linked) {
    return (
      <div className="pair-screen">
        <div className="pair-card">
          <div className="brand-mini">GestureDock</div>
          <h1>Connect controller</h1>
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
              Enable gyro
            </button>
          </div>
          {detail ? <p className="hint">{detail}</p> : null}
          <p className="hint">
            Then rotate to landscape. Arm OS control on the PC.
            {isNativeApp() ? " Native WS port 47832." : null}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="fullscreen-controller">
      <div className="hud">
        <div className="mode-tabs">
          {(
            [
              ["gamepad", "Gamepad"],
              ["wheel", "Wheel"],
              ["gyro", "Gyro"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={mode === id ? "active" : ""}
              onClick={() => setMode(id)}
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

      <div className="controller-fill">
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
                Enable gyro
              </button>
              <button type="button" className="secondary" onClick={calibrate}>
                Zero gyro
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  bridgeRef.current?.disconnect();
                  setShowSettings(false);
                }}
              >
                Disconnect
              </button>
              <button type="button" className="primary" onClick={() => setShowSettings(false)}>
                Back to controller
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
