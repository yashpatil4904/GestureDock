import { useEffect, useRef, useState } from "react";
import type { ControllerStatusView, SlotStatusView } from "../../shared/types";

const MODES = [
  { id: "blender", label: "BLENDER", blurb: "Spin objects in 3D" },
  { id: "gamepad", label: "GAMEPAD", blurb: "Full Xbox pad" },
  { id: "wheel", label: "WHEEL", blurb: "Race steer + pedals" },
  { id: "gyro", label: "GYRO", blurb: "Tilt to drive" },
] as const;

type RigState = "idle" | "scanning" | "connected";

interface LiveStageProps {
  controller: ControllerStatusView | null;
  linked: boolean;
  phoneMode: string | null;
  slots: { 1: boolean; 2: boolean };
}

const STATE_COPY: Record<RigState, { icon: string; text: string }> = {
  idle: { icon: "⌁", text: "WAITING" },
  scanning: { icon: "◎", text: "PAIRING" },
  connected: { icon: "✓", text: "CONNECTED" },
};

function OrbitHalf({ half }: { half: "back" | "front" }) {
  return (
    <div className={`orbit-hemi ${half}`} aria-hidden>
      <div className="orbit-pose pose-a">
        <div className={`orbit-clip ${half}`}>
          <svg className="orbit-disk disk-a" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="92" />
          </svg>
        </div>
      </div>
      <div className="orbit-pose pose-b">
        <div className={`orbit-clip ${half}`}>
          <svg className="orbit-disk disk-b" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="92" />
          </svg>
        </div>
      </div>
    </div>
  );
}

function RigPhone({
  state,
  slot,
  player,
  tiltX,
  tiltY,
}: {
  state: RigState;
  slot?: SlotStatusView;
  player?: 1 | 2;
  tiltX: number;
  tiltY: number;
}) {
  const copy = STATE_COPY[state];
  const mode = slot?.phoneMode ?? null;
  const lx = slot?.axes.leftX ?? 0;
  const ly = slot?.axes.leftY ?? 0;

  return (
    <div
      className={`rig-phone ${state} ${player === 2 ? "p2" : "p1"}`}
      style={{
        transform: `rotateX(${14 + tiltY * 10}deg) rotateY(${-24 + tiltX * 14}deg) rotateZ(${tiltX * 4}deg)`,
      }}
    >
      <span className="rig-btn silent" />
      <span className="rig-btn vol-up" />
      <span className="rig-btn vol-down" />
      <span className="rig-btn power" />
      <div className="rig-bezel">
        <div className="rig-glass">
          <div className="rig-island">
            <i />
            <b />
          </div>
          <div className="rig-status">
            <span>9:41</span>
            <span className="rig-status-right">
              <em />
              <em />
              <strong />
            </span>
          </div>
          <div className="energy-wave wave-one" />
          <div className="energy-wave wave-two" />
          <div className="energy-wave wave-three" />
          {state === "scanning" ? <div className="scan-line" /> : null}
          <div className="rig-shine" />
          <div className="phone-center">
            <div className="connection-symbol">{copy.icon}</div>
            <div className="connection-status">{copy.text}</div>
            {state === "connected" ? (
              <div className="rig-screen-meta">
                <span>{player ? `P${player}` : "P1"}</span>
                <span>{mode ?? "ready"}</span>
              </div>
            ) : null}
            {state === "connected" ? (
              <div className="rig-mini-stick" aria-hidden>
                <i style={{ transform: `translate(${lx * 10}px, ${-ly * 10}px)` }} />
              </div>
            ) : null}
          </div>
          <div className="rig-home" />
        </div>
      </div>
    </div>
  );
}

export function LiveStage({ controller, phoneMode, slots }: LiveStageProps) {
  const count = Number(slots[1]) + Number(slots[2]);
  const prevSlots = useRef({ 1: false, 2: false });
  const timers = useRef<number[]>([]);
  const [scan1, setScan1] = useState(false);
  const [scan2, setScan2] = useState(false);
  const [linkFx, setLinkFx] = useState<string | null>(null);

  useEffect(() => {
    const was = prevSlots.current;
    const rose1 = Boolean(slots[1]) && !was[1];
    const rose2 = Boolean(slots[2]) && !was[2];
    prevSlots.current = { 1: Boolean(slots[1]), 2: Boolean(slots[2]) };

    if (rose1) {
      setScan1(true);
      timers.current.push(window.setTimeout(() => setScan1(false), 1400));
    }
    if (rose2) {
      setScan2(true);
      timers.current.push(window.setTimeout(() => setScan2(false), 1400));
    }
    if (rose1 || rose2) {
      const label = slots[1] && slots[2] ? "CO-OP LINK" : slots[2] ? "P2 SYNC" : "P1 SYNC";
      setLinkFx(label);
      timers.current.push(window.setTimeout(() => setLinkFx(null), 1600));
    }
    if (!slots[1]) setScan1(false);
    if (!slots[2]) setScan2(false);
  }, [slots[1], slots[2]]);

  useEffect(
    () => () => {
      timers.current.forEach((id) => window.clearTimeout(id));
    },
    [],
  );

  const state1: RigState = !slots[1] ? "idle" : scan1 ? "scanning" : "connected";
  const state2: RigState = !slots[2] ? "idle" : scan2 ? "scanning" : "connected";
  const showGhost = count === 0;
  const armed = controller?.armed ?? false;
  const activeModes = new Set(
    [controller?.slots[1]?.phoneMode, controller?.slots[2]?.phoneMode, phoneMode].filter(Boolean),
  );
  const labelState: RigState = scan1 || scan2 ? "scanning" : count ? "connected" : "idle";
  const headline =
    count === 2 ? "Two phones in the room" : count === 1 ? "Phone in the room" : "Waiting for a phone";

  return (
    <div className={`live-stage ${count ? "linked" : ""} ${count === 2 ? "coop" : ""} ${linkFx ? "booting" : ""}`}>
      <div className="connection-grid" />
      {linkFx ? (
        <div className="cyber-boot" aria-hidden>
          <div className="cyber-boot-scan" />
          <div className="cyber-boot-grid" />
          <p className="cyber-boot-kicker">NEURAL DOCK</p>
          <strong className="cyber-boot-title">{linkFx}</strong>
          <span className="cyber-boot-sub">handshake // aes-orbit // pad online</span>
        </div>
      ) : null}
      <OrbitHalf half="back" />
      <div className="mode-marquee" aria-hidden>
        <div className="mode-marquee-track">
          {[0, 1].map((copy) => (
            <span key={copy}>
              {MODES.map((mode) => mode.label).join("  ·  ")}
              {"  ·  "}
            </span>
          ))}
        </div>
      </div>
      <div className="mode-orbit">
        {MODES.map((mode, index) => (
          <article
            key={mode.id}
            className={`mode-card mode-card-${index} ${activeModes.has(mode.id) ? "live" : ""}`}
          >
            <b>{mode.label}</b>
            <span>{mode.blurb}</span>
          </article>
        ))}
      </div>

      <div className={`rig-stage ${count === 2 ? "duo" : ""}`}>
        {showGhost ? (
          <RigPhone
            state="idle"
            tiltX={0}
            tiltY={0}
          />
        ) : null}
        {slots[1] ? (
          <RigPhone
            state={state1}
            slot={controller?.slots[1]}
            player={1}
            tiltX={controller?.slots[1]?.axes.leftX ?? 0}
            tiltY={controller?.slots[1]?.axes.leftY ?? 0}
          />
        ) : null}
        {slots[2] ? (
          <RigPhone
            state={state2}
            slot={controller?.slots[2]}
            player={2}
            tiltX={controller?.slots[2]?.axes.leftX ?? 0}
            tiltY={controller?.slots[2]?.axes.leftY ?? 0}
          />
        ) : null}
      </div>

      <OrbitHalf half="front" />

      <div className="live-hud">
        <div>
          <span className="kicker">Live rig / {STATE_COPY[labelState].text}</span>
          <strong>{headline}</strong>
        </div>
        <div className="live-pills">
          <span className={`chip ${slots[1] ? "on" : ""}`}>{slots[1] ? "P1" : "Idle"}</span>
          <span className={`chip ${slots[2] ? "on" : ""}`}>{slots[2] ? "P2" : "P2 off"}</span>
          <span className={`chip ${armed ? "hot" : ""}`}>{armed ? "Armed" : "Safe"}</span>
          {phoneMode ? <span className="chip on">{phoneMode}</span> : null}
        </div>
      </div>
    </div>
  );
}
