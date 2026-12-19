import { useEffect, useMemo, useRef, useState } from "react";
import {
  BLENDER_NAV_PROFILE_ID,
  GAMEPAD_PROFILE_ID,
  type PadButtons,
  type PhoneControlMode,
  type PlayerSlot,
} from "@gesturedock/protocol";
import {
  PhoneBridge,
  canUseLocalBridgeFromPage,
  readQueryParams,
  type BridgeState,
  type SlotPreference,
} from "./bridge";
import { QrScanOverlay } from "./QrScanOverlay";
import { isRemoteHostedUi, type PairingFromQr } from "./pairingQr";
import { BlenderMode } from "./controller/BlenderMode";
import { GamepadMode } from "./controller/GamepadMode";
import { GyroMode } from "./controller/GyroMode";
import { TiltLandscapeShell } from "./controller/TiltLandscapeShell";
import { emptyButtons } from "./controller/types";
import { WheelMode } from "./controller/WheelMode";
import { isNativeApp, prepareNativeShell } from "./native";
import markUrl from "./mark.svg";
import {
  deviceOrientationToQuat,
  matchQuatHemisphere,
  objectOrientQuat,
  quatToEulerDeg,
  shortestAngle,
  unwrapRelative,
  type Quat,
} from "./orientMath";
import {
  gyroAxesForScreen,
  lockLandscapeForTilt,
  unlockOrientation,
} from "./orientationLock";
import { setSessionKeepAlive } from "./sessionKeepAlive";
import {
  isSensorSecureContext,
  requestOrientationPermission,
  subscribeOrientation,
} from "./sensors";

const PAD_HZ = 50;
const MIN_INTERVAL_MS = 1000 / PAD_HZ;
const CLOUD_MIN_INTERVAL_MS = 50;
const CLOUD_HEARTBEAT_MS = 200;

function shouldJoinCloud(ws: string): boolean {
  if (ws.trim()) return false;
  if (isNativeApp()) return true;
  return !canUseLocalBridgeFromPage();
}
const IDENTITY_QUAT: Quat = { w: 1, x: 0, y: 0, z: 0 };

export function App() {
  const initial = useMemo(() => readQueryParams(), []);
  const [code, setCode] = useState(initial.code);
  const [wsHost, setWsHost] = useState(initial.ws);
  const [slotPref, setSlotPref] = useState<SlotPreference>(initial.slot);
  const [showQrScan, setShowQrScan] = useState(false);
  const [playerSlot, setPlayerSlot] = useState<PlayerSlot | null>(null);
  const [slotOccupancy, setSlotOccupancy] = useState<{ 1: boolean; 2: boolean }>({
    1: false,
    2: false,
  });
  const [bridgeState, setBridgeState] = useState<BridgeState>("idle");
  const [detail, setDetail] = useState("");
  const [sensorsOn, setSensorsOn] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const [angles, setAngles] = useState({ alpha: 0, beta: 0, gamma: 0 });
  const [mode, setMode] = useState<PhoneControlMode>("blender");
  const [showSettings, setShowSettings] = useState(false);
  const playerSlotRef = useRef<PlayerSlot | null>(null);
  const [left, setLeft] = useState({ x: 0, y: 0 });
  const [right, setRight] = useState({ x: 0, y: 0 });
  const [leftTrigger, setLeftTrigger] = useState(0);
  const [rightTrigger, setRightTrigger] = useState(0);
  const [buttons, setButtons] = useState<PadButtons>(emptyButtons);

  const bridgeRef = useRef<PhoneBridge | null>(null);
  const sendPadNowRef = useRef<() => void>(() => undefined);
  const latestAngles = useRef(angles);
  const lastSentAt = useRef(0);
  const zeroRef = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);
  const zeroQuatRef = useRef<Quat | null>(null);
  const prevQuatRef = useRef<Quat | null>(null);
  const prevRelRef = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);
  const calibrateSeqRef = useRef(0);
  const wantSessionRef = useRef(false);
  /** Live steer from WheelMode RAF — avoid setState-per-frame (kills pedal touches). */
  const wheelLiveRef = useRef(0);
  const leftTriggerRef = useRef(0);
  const rightTriggerRef = useRef(0);
  const buttonsRef = useRef<PadButtons>(emptyButtons());
  const leftStickRef = useRef({ x: 0, y: 0 });
  const rightStickRef = useRef({ x: 0, y: 0 });
  const padDirtyRef = useRef(false);
  const stateRef = useRef({
    mode,
    left,
    right,
    wheel: 0,
    leftTrigger,
    rightTrigger,
    buttons,
    calibrated,
  });

  playerSlotRef.current = playerSlot;

  stateRef.current = {
    mode,
    left,
    right,
    wheel: wheelLiveRef.current,
    leftTrigger: leftTriggerRef.current,
    rightTrigger: rightTriggerRef.current,
    buttons: buttonsRef.current,
    calibrated,
  };
  const linked = bridgeState === "linked";

  useEffect(() => {
    void prepareNativeShell();
    const bridge = new PhoneBridge({
      onState: (state, message) => {
        setBridgeState(state);
        if (message) setDetail(message);
        if (state === "linked") {
          wantSessionRef.current = true;
          bridge.setAutoReconnect(true);
          const slot = bridge.playerSlot;
          setDetail(
            slot
              ? `Connected as Player ${slot} — stays live until Disconnect`
              : "Connected — screen can sleep; stays live until Disconnect",
          );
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
          if (state === "idle") setPlayerSlot(null);
          if (message) setDetail(message);
        }
      },
      onSlot: (slot, occupancy) => {
        setPlayerSlot(slot);
        if (occupancy) setSlotOccupancy(occupancy);
      },
      onMessage: () => undefined,
    });
    bridgeRef.current = bridge;
    bridge.setSlotPreference(initial.slot);

    // StrictMode remounts immediately; delay auto-connect so the first
    // handshake is not closed before it opens.
    const boot = window.setTimeout(() => {
      if (bridgeRef.current !== bridge) return;
      if (!initial.code) return;
      wantSessionRef.current = true;
      bridge.setAutoReconnect(true);
      if (shouldJoinCloud(initial.ws)) {
        bridge.connectCloud(initial.code, initial.slot);
      } else {
        bridge.connect(initial.ws, initial.code, initial.slot);
      }
    }, 0);

    return () => {
      window.clearTimeout(boot);
      void unlockOrientation();
      wantSessionRef.current = false;
      bridge.setAutoReconnect(false);
      bridge.disconnect();
      void setSessionKeepAlive(false);
    };
  }, [initial.code, initial.ws]);

  // Landscape lock ONLY while Tilt/Gyro is active — other modes stay free.
  // iOS often ignores orientation.lock; TiltLandscapeShell counter-rotates the UI.
  useEffect(() => {
    if (mode !== "gyro") {
      document.documentElement.classList.remove("tilt-landscape-lock");
      void unlockOrientation();
      return;
    }
    document.documentElement.classList.add("tilt-landscape-lock");
    void lockLandscapeForTilt();
    setDetail("Tilt: hold landscape · UI stays locked even if iOS rotates");
    return () => {
      document.documentElement.classList.remove("tilt-landscape-lock");
      void unlockOrientation();
    };
  }, [mode]);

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
    if (!linked) {
      sendPadNowRef.current = () => undefined;
      return;
    }

    const sendPad = () => {
      const now = performance.now();
      const cloud = bridgeRef.current?.transportMode === "cloud";
      if (cloud && now - lastSentAt.current < CLOUD_MIN_INTERVAL_MS) {
        padDirtyRef.current = true;
        return;
      }
      lastSentAt.current = now;
      padDirtyRef.current = false;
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

      const slot = playerSlotRef.current ?? undefined;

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
          playerSlot: slot,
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

      let leftX = leftStickRef.current.x;
      let leftY = leftStickRef.current.y;
      let rightX = rightStickRef.current.x;
      let rightY = rightStickRef.current.y;
      const wheelVal = wheelLiveRef.current;
      const lt = leftTriggerRef.current;
      const rt = rightTriggerRef.current;
      const btns = buttonsRef.current;

      // Gyro / tilt: screen-aware axes (landscape hold + tilt to turn).
      if (s.mode === "gyro") {
        const g = gyroAxesForScreen(rel.beta, rel.gamma);
        leftX = g.steer;
        rightX = g.steer * 0.85;
        rightY = -g.tip;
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
        leftTrigger: lt,
        rightTrigger: rt,
        wheel: wheelVal,
        buttons: btns,
        playerSlot: slot,
      });
    };

    sendPadNowRef.current = sendPad;
    const id = window.setInterval(() => {
      const now = performance.now();
      const cloud = bridgeRef.current?.transportMode === "cloud";
      const minGap = cloud ? CLOUD_MIN_INTERVAL_MS : MIN_INTERVAL_MS;
      if (now - lastSentAt.current < minGap) return;
      // Cloud relay is one Lambda per frame. Idle 50 Hz floods time out the room
      // and drop the socket; keep a slower heartbeat and send immediately on input.
      if (cloud && now - lastSentAt.current < CLOUD_HEARTBEAT_MS && !padDirtyRef.current) return;
      sendPad();
    }, MIN_INTERVAL_MS);

    return () => {
      sendPadNowRef.current = () => undefined;
      window.clearInterval(id);
    };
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
      setDetail("Enter pairing / room code");
      return;
    }
    wantSessionRef.current = true;
    bridgeRef.current?.setAutoReconnect(true);
    bridgeRef.current?.setSlotPreference(slotPref);
    // Room code alone joins the cloud room unless this page can open the desktop bridge.
    if (shouldJoinCloud(wsHost)) {
      bridgeRef.current?.connectCloud(code, slotPref);
      setDetail("Joining cloud room…");
      return;
    }
    bridgeRef.current?.connect(wsHost, code, slotPref);
  }

  function applyQrResult(result: PairingFromQr) {
    setShowQrScan(false);
    const nextCode = (result.code || code).trim().toUpperCase();
    const nextSlot = result.slot ?? slotPref;
    if (result.code) setCode(result.code);
    if (result.slot) setSlotPref(result.slot);

    // Amplify: cloud join with code from QR.
    if (isRemoteHostedUi()) {
      if (!nextCode) {
        setDetail("QR missing pairing code");
        return;
      }
      wantSessionRef.current = true;
      bridgeRef.current?.setAutoReconnect(true);
      bridgeRef.current?.setSlotPreference(nextSlot);
      bridgeRef.current?.connectCloud(nextCode, nextSlot);
      setDetail("QR → cloud room…");
      return;
    }

    // Native APK: QR → cleartext ws://PC:47832 (not self-signed wss).
    if (result.ws) setWsHost(result.ws);
    if (!nextCode) {
      setDetail("QR missing pairing code");
      return;
    }
    if (isNativeApp() && !result.ws) {
      // Bare code in QR → cloud
      wantSessionRef.current = true;
      bridgeRef.current?.setAutoReconnect(true);
      bridgeRef.current?.setSlotPreference(nextSlot);
      bridgeRef.current?.connectCloud(nextCode, nextSlot);
      setDetail("QR code → cloud room…");
      return;
    }
    wantSessionRef.current = true;
    bridgeRef.current?.setAutoReconnect(true);
    bridgeRef.current?.setSlotPreference(nextSlot);
    bridgeRef.current?.connect(result.ws || wsHost, nextCode, nextSlot, "local");
    setDetail(
      isNativeApp()
        ? `QR → LAN ${result.ws || "bridge"}…`
        : "QR scanned — connecting…",
    );
  }

  function switchSlot(next: PlayerSlot) {
    setSlotPref(next);
    bridgeRef.current?.claimSlot(next);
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
    leftStickRef.current = { x: 0, y: 0 };
    rightStickRef.current = { x: 0, y: 0 };
    wheelLiveRef.current = 0;
    setLeftTrigger(0);
    setRightTrigger(0);
    leftTriggerRef.current = 0;
    rightTriggerRef.current = 0;
    setButtons(emptyButtons());
    buttonsRef.current = emptyButtons();
    // Lock is applied in the mode effect (user gesture from this tap helps iOS/Android).
    if (next === "gyro") {
      void lockLandscapeForTilt();
    } else {
      void unlockOrientation();
    }
    if (next === "blender") {
      bridgeRef.current?.send({ type: "profile_select", profileId: BLENDER_NAV_PROFILE_ID });
    } else {
      // Touch pad / gyro / wheel → virtual Xbox output on desktop
      bridgeRef.current?.send({ type: "profile_select", profileId: GAMEPAD_PROFILE_ID });
    }
  }

  function setButton(key: keyof PadButtons, down: boolean) {
    const next = { ...buttonsRef.current, [key]: down };
    buttonsRef.current = next;
    setButtons(next);
    padDirtyRef.current = true;
    sendPadNowRef.current();
  }

  function setTrigger(side: "left" | "right", value: number) {
    if (side === "left") {
      leftTriggerRef.current = value;
      setLeftTrigger(value);
    } else {
      rightTriggerRef.current = value;
      setRightTrigger(value);
    }
    padDirtyRef.current = true;
    sendPadNowRef.current();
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
  const gyroMapped = gyroAxesForScreen(relative.beta, relative.gamma);
  const steer = gyroMapped.steer;
  const lookY = gyroMapped.tip;

  if (!linked) {
    return (
      <div className={`pair-screen ${bridgeState === "connecting" ? "is-connecting" : ""}`}>
        <div className="pair-aurora" aria-hidden />
        <div className="pair-grid" aria-hidden />
        <div className="pair-card">
          <div className="pair-brand">
            <img className="pair-mark" src={markUrl} alt="" />
            <div>
              <div className="brand-mini">GestureDock</div>
              <p>Phone controller</p>
            </div>
            <span className={`pair-status ${bridgeState === "connecting" ? "hot" : ""}`}>
              {bridgeState === "connecting" ? "LINKING" : "READY"}
            </span>
          </div>
          <h1>Connect your phone</h1>
          {!isSensorSecureContext() ? (
            <p className="warn">Open via desktop HTTPS QR for iOS sensors.</p>
          ) : null}
          {isRemoteHostedUi() ? (
            <p className="hint">
              <strong>Cloud mode:</strong> enter the desktop room code (or Scan QR). Desktop must
              show cloud room “linked”. Same Wi‑Fi? Prefer the LAN QR on the PC instead.
            </p>
          ) : null}
          <button
            type="button"
            className="qr-scan-btn"
            onClick={() => {
              setDetail("");
              setShowQrScan(true);
            }}
          >
            Scan QR
          </button>
          <label>
            {isRemoteHostedUi() ? "Room code" : "Code"}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABCD"
              autoCapitalize="characters"
            />
          </label>
          {!isRemoteHostedUi() ? (
            <label>
              {isNativeApp() ? "PC LAN IP (optional)" : "Desktop address"}
              <input
                value={wsHost}
                onChange={(e) => setWsHost(e.target.value)}
                placeholder={
                  isNativeApp()
                    ? "blank = cloud · or 192.168.x.x from desktop"
                    : "auto from QR"
                }
              />
            </label>
          ) : null}
          <div className="slot-picker" role="group" aria-label="Player slot">
            <span className="slot-picker-label">Player</span>
            {(
              [
                ["auto", "Auto"],
                [1, "P1"],
                [2, "P2"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={String(id)}
                type="button"
                className={slotPref === id ? "active" : ""}
                onClick={() => setSlotPref(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="pair-actions">
            <button
              type="button"
              className="primary"
              onClick={connect}
              disabled={bridgeState === "connecting"}
            >
              {bridgeState === "connecting" ? "Connecting…" : "Connect"}
            </button>
            <button type="button" className="secondary" onClick={enableSensors}>
              Enable sensors
            </button>
          </div>
          {detail ? <p className="hint">{detail}</p> : null}
          <p className="hint">
            {isNativeApp()
              ? "APK: Scan desktop QR (LAN) or enter room code only (cloud). Desktop must be running."
              : isRemoteHostedUi()
                ? "Cloud: Amplify → AWS room → your PC (ViGEm). Two phones = P1 + P2."
                : "LAN: scan desktop QR or type the code. Two phones = P1 + P2 co-op."}
          </p>
        </div>
        {showQrScan ? (
          <QrScanOverlay onResult={applyQrResult} onCancel={() => setShowQrScan(false)} />
        ) : null}
      </div>
    );
  }

  const gamepadOnly = mode === "gamepad";

  return (
    <TiltLandscapeShell active={mode === "gyro"}>
      <div
        className={`fullscreen-controller ${gamepadOnly ? "gamepad-only" : ""} ${mode === "gyro" ? "tilt-mode" : ""}`}
      >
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
            {playerSlot ? <span className="hud-slot">P{playerSlot}</span> : null}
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
              onLeft={(x, y) => {
                leftStickRef.current = { x, y };
                setLeft({ x, y });
                padDirtyRef.current = true;
                sendPadNowRef.current();
              }}
              onRight={(x, y) => {
                rightStickRef.current = { x, y };
                setRight({ x, y });
                padDirtyRef.current = true;
                sendPadNowRef.current();
              }}
              onButton={setButton}
              onTrigger={setTrigger}
              onSelectMode={selectMode}
            />
          ) : null}
          {mode === "wheel" ? (
            <WheelMode
              leftTrigger={leftTrigger}
              rightTrigger={rightTrigger}
              buttons={buttons}
              onWheel={(v) => {
                wheelLiveRef.current = v;
                padDirtyRef.current = true;
              }}
              onTrigger={setTrigger}
              onButton={setButton}
            />
          ) : null}
          {mode === "gyro" ? (
            <GyroMode
              angles={angles}
              steer={steer}
              lookX={steer}
              lookY={-lookY}
              buttons={buttons}
              leftTrigger={leftTrigger}
              rightTrigger={rightTrigger}
              onButton={setButton}
              onTrigger={setTrigger}
              onCalibrate={calibrate}
            />
          ) : null}
        </div>

        {showSettings ? (
          <div className="settings-overlay" onClick={() => setShowSettings(false)}>
            <div className="settings-sheet" onClick={(e) => e.stopPropagation()}>
              <p className="brand-mini">GestureDock</p>
              <h2>Session</h2>
              <p className="hint">
                {detail || "Connected to desktop"}
                {playerSlot ? ` · You are Player ${playerSlot}` : ""}
              </p>
              <div className="slot-picker in-sheet" role="group" aria-label="Switch player">
                <span className="slot-picker-label">Switch</span>
                <button
                  type="button"
                  className={playerSlot === 1 ? "active" : ""}
                  disabled={slotOccupancy[1] && playerSlot !== 1}
                  onClick={() => switchSlot(1)}
                >
                  P1
                </button>
                <button
                  type="button"
                  className={playerSlot === 2 ? "active" : ""}
                  disabled={slotOccupancy[2] && playerSlot !== 2}
                  onClick={() => switchSlot(2)}
                >
                  P2
                </button>
              </div>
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
                    setPlayerSlot(null);
                    setDetail("");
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
    </TiltLandscapeShell>
  );
}
