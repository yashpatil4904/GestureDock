import { useEffect, useMemo, useRef, useState } from "react";
import { PhoneBridge, readQueryParams, type BridgeState } from "./bridge";
import {
  isSensorSecureContext,
  requestOrientationPermission,
  subscribeOrientation,
} from "./sensors";

const MOTION_HZ = 45;
const MIN_INTERVAL_MS = 1000 / MOTION_HZ;

export function App() {
  const initial = useMemo(() => readQueryParams(), []);
  const [code, setCode] = useState(initial.code);
  const [wsHost, setWsHost] = useState(initial.ws);
  const [bridgeState, setBridgeState] = useState<BridgeState>("idle");
  const [detail, setDetail] = useState("");
  const [sensorsOn, setSensorsOn] = useState(false);
  const [angles, setAngles] = useState({ alpha: 0, beta: 0, gamma: 0 });
  const [profileName, setProfileName] = useState("—");

  const bridgeRef = useRef<PhoneBridge | null>(null);
  const latestAngles = useRef(angles);
  const lastSentAt = useRef(0);
  const zeroRef = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);

  useEffect(() => {
    const bridge = new PhoneBridge({
      onState: (state, message) => {
        setBridgeState(state);
        if (message) setDetail(message);
        if (state === "linked") setDetail("Linked to desktop");
      },
      onMessage: (message) => {
        if (message.type === "hello_ack" && message.ok) {
          const match = message.profiles?.find((p) => p.id === message.profileId);
          setProfileName(match?.name ?? message.profileId ?? "—");
        }
        if (message.type === "status") {
          setProfileName(message.profileId);
        }
        if (message.type === "profile_select") {
          setProfileName(message.profileId);
        }
      },
    });
    bridgeRef.current = bridge;
    return () => bridge.disconnect();
  }, []);

  useEffect(() => {
    if (!sensorsOn) return;

    const unsubscribe = subscribeOrientation((sample) => {
      latestAngles.current = sample;
      setAngles(sample);

      if (!zeroRef.current) {
        zeroRef.current = { ...sample };
        bridgeRef.current?.send({ type: "calibrate", ...sample });
        setDetail("Auto-calibrated — current pose is neutral");
      }

      const now = performance.now();
      if (now - lastSentAt.current < MIN_INTERVAL_MS) return;
      lastSentAt.current = now;

      const zero = zeroRef.current;
      const relative = {
        alpha: shortest(sample.alpha - zero.alpha),
        beta: sample.beta - zero.beta,
        gamma: sample.gamma - zero.gamma,
      };

      bridgeRef.current?.send({
        type: "motion",
        t: Date.now(),
        alpha: relative.alpha,
        beta: relative.beta,
        gamma: relative.gamma,
      });
    });

    return unsubscribe;
  }, [sensorsOn]);

  async function enableSensors() {
    const permission = await requestOrientationPermission();
    if (permission === "insecure") {
      setDetail(
        "iOS Safari needs HTTPS. Open the https:// QR URL from the desktop app (not plain http), tap through the certificate warning, then try again.",
      );
      return;
    }
    if (permission === "denied") {
      setDetail("Sensor permission denied — allow Motion & Orientation Access when Safari asks");
      return;
    }
    if (permission === "unsupported") {
      setDetail("Device orientation is not available in this browser");
      return;
    }
    zeroRef.current = null;
    setSensorsOn(true);
    setDetail("Sensors enabled — auto-calibrating on next reading");
  }

  function connect() {
    if (!code.trim()) {
      setDetail("Enter the pairing code from your desktop");
      return;
    }
    bridgeRef.current?.connect(wsHost, code);
  }

  function calibrate() {
    zeroRef.current = { ...latestAngles.current };
    bridgeRef.current?.send({
      type: "calibrate",
      ...latestAngles.current,
    });
    setDetail("Calibrated — current pose is neutral");
  }

  const statusDot =
    bridgeState === "linked" ? "ok" : bridgeState === "connecting" ? "warn" : bridgeState === "error" ? "err" : "";

  return (
    <div className="app">
      <div className="brand">GestureDock</div>
      <h1>Phone controller</h1>
      <p className="lede">
        Pair with your laptop, enable sensors, then tilt to drive the active desktop demo.
        {!isSensorSecureContext() ? (
          <>
            {" "}
            <strong style={{ color: "#ffb4b4" }}>
              This page is not HTTPS — iOS sensors will not work. Use the desktop QR (https).
            </strong>
          </>
        ) : null}
      </p>

      <div className="card status">
        <div className="pill">
          <span className={`dot ${statusDot}`} />
          {bridgeState}
        </div>
        <div className="hint">Profile: {profileName}</div>
      </div>

      <div className="card">
        <label htmlFor="code">Pairing code</label>
        <input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="ABCD"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
        />
        <div style={{ height: 12 }} />
        <label htmlFor="ws">Desktop address (optional)</label>
        <input
          id="ws"
          value={wsHost}
          onChange={(e) => setWsHost(e.target.value)}
          placeholder="leave blank if opened via desktop QR"
          style={{ letterSpacing: "0.02em", textTransform: "none", fontSize: "0.95rem" }}
        />
        <div style={{ height: 14 }} />
        <button type="button" onClick={connect} disabled={bridgeState === "connecting"}>
          {bridgeState === "linked" ? "Reconnect" : "Connect"}
        </button>
      </div>

      <div className="actions">
        <button type="button" className="secondary" onClick={enableSensors}>
          Enable sensors
        </button>
        <button type="button" className="secondary" onClick={calibrate} disabled={!sensorsOn}>
          Calibrate
        </button>
      </div>

      <div className="card metrics">
        <div className="metric">
          <span>α</span>
          <strong>{angles.alpha.toFixed(1)}°</strong>
        </div>
        <div className="metric">
          <span>β</span>
          <strong>{angles.beta.toFixed(1)}°</strong>
        </div>
        <div className="metric">
          <span>γ</span>
          <strong>{angles.gamma.toFixed(1)}°</strong>
        </div>
      </div>

      {detail ? <p className="hint">{detail}</p> : null}
      <p className="hint">
        Tip: keep the phone in landscape or portrait consistently after calibrating. Same Wi‑Fi as the
        laptop is required for this MVP.
      </p>
    </div>
  );
}

function shortest(delta: number): number {
  let d = delta;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}
