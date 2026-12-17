/** Shared GestureDock motion-control protocol */

export const PROTOCOL_VERSION = 1;
export const DEFAULT_BRIDGE_PORT = 47831;
/** WebSocket path on the HTTPS bridge (same origin as the phone UI). */
export const BRIDGE_WS_PATH = "/bridge";

export type OrientationAxis = "alpha" | "beta" | "gamma";

export interface MotionSample {
  t: number;
  alpha: number;
  beta: number;
  gamma: number;
  accel?: {
    x: number;
    y: number;
    z: number;
  };
}

export interface MappingRule {
  /** Sensor axis after calibration (relative degrees). */
  source: OrientationAxis;
  /** Dot-path target consumed by a demo mapper, e.g. model.rotation.y */
  target: string;
  /** Degrees of input → units of output. */
  scale?: number;
  /** Absolute degrees ignored around zero. */
  deadzone?: number;
  /** Clamp absolute input degrees before scale. */
  clamp?: number;
}

export interface MappingProfile {
  id: string;
  name: string;
  description?: string;
  rules: MappingRule[];
}

export type HelloMessage = {
  type: "hello";
  protocolVersion: number;
  code: string;
  deviceId: string;
};

export type HelloAckMessage = {
  type: "hello_ack";
  ok: boolean;
  reason?: string;
  profileId?: string;
  profiles?: Array<Pick<MappingProfile, "id" | "name">>;
};

export type MotionMessage = {
  type: "motion";
} & MotionSample;

export type ProfileSelectMessage = {
  type: "profile_select";
  profileId: string;
};

export type CalibrateMessage = {
  type: "calibrate";
  /** Absolute orientation at rest; phone may omit and desktop uses last motion. */
  alpha?: number;
  beta?: number;
  gamma?: number;
};

export type StatusMessage = {
  type: "status";
  linked: boolean;
  profileId: string;
  clientCount: number;
};

export type ProtocolMessage =
  | HelloMessage
  | HelloAckMessage
  | MotionMessage
  | ProfileSelectMessage
  | CalibrateMessage
  | StatusMessage;

export const PROFILES: MappingProfile[] = [
  {
    id: "demo-3d-rotate",
    name: "3D Rotate",
    description: "Tilt and twist the phone to rotate a 3D model",
    rules: [
      { source: "beta", target: "model.rotation.x", scale: Math.PI / 180, deadzone: 2, clamp: 60 },
      { source: "gamma", target: "model.rotation.y", scale: Math.PI / 180, deadzone: 2, clamp: 60 },
      { source: "alpha", target: "model.rotation.z", scale: Math.PI / 180, deadzone: 4, clamp: 90 },
    ],
  },
  {
    id: "demo-timeline",
    name: "Timeline Scrub",
    description: "Tilt left/right to scrub a timeline playhead",
    rules: [
      { source: "gamma", target: "timeline.rate", scale: 1 / 45, deadzone: 4, clamp: 45 },
      { source: "beta", target: "timeline.fine", scale: 1 / 90, deadzone: 6, clamp: 30 },
    ],
  },
];

export function getProfile(id: string): MappingProfile | undefined {
  return PROFILES.find((p) => p.id === id);
}

export function encodeMessage(message: ProtocolMessage): string {
  return JSON.stringify(message);
}

export function decodeMessage(raw: string): ProtocolMessage | null {
  try {
    const parsed = JSON.parse(raw) as ProtocolMessage;
    if (!parsed || typeof parsed !== "object" || typeof parsed.type !== "string") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generatePairingCode(length = 4): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function applyDeadzone(value: number, deadzone = 0): number {
  if (Math.abs(value) <= deadzone) return 0;
  const sign = Math.sign(value);
  return sign * (Math.abs(value) - deadzone);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Map a calibrated relative orientation sample through profile rules.
 * Returns a flat map of target path → numeric value.
 */
export function mapMotion(
  sample: Pick<MotionSample, "alpha" | "beta" | "gamma">,
  profile: MappingProfile,
): Record<string, number> {
  const axes: Record<OrientationAxis, number> = {
    alpha: sample.alpha,
    beta: sample.beta,
    gamma: sample.gamma,
  };

  const out: Record<string, number> = {};
  for (const rule of profile.rules) {
    let v = axes[rule.source];
    if (rule.clamp != null) {
      v = clamp(v, -rule.clamp, rule.clamp);
    }
    v = applyDeadzone(v, rule.deadzone ?? 0);
    out[rule.target] = v * (rule.scale ?? 1);
  }
  return out;
}

/** Exponential moving average for smoother control feel. */
export function smoothValue(previous: number, next: number, alpha = 0.35): number {
  return previous + (next - previous) * alpha;
}

export function relativeOrientation(
  absolute: Pick<MotionSample, "alpha" | "beta" | "gamma">,
  zero: Pick<MotionSample, "alpha" | "beta" | "gamma">,
): Pick<MotionSample, "alpha" | "beta" | "gamma"> {
  return {
    alpha: shortestAngleDelta(absolute.alpha, zero.alpha),
    beta: absolute.beta - zero.beta,
    gamma: absolute.gamma - zero.gamma,
  };
}

function shortestAngleDelta(current: number, zero: number): number {
  let d = current - zero;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}
