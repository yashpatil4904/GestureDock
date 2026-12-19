/** Shared GestureDock motion-control protocol */

export const PROTOCOL_VERSION = 1;
export const DEFAULT_BRIDGE_PORT = 47831;
/** Cleartext WS for native Capacitor apps (avoids self-signed WSS trust issues). */
export const CLEARTEXT_BRIDGE_PORT = 47832;
/** WebSocket path on the HTTPS bridge (same origin as the phone UI). */
export const BRIDGE_WS_PATH = "/bridge";

export type OrientationAxis = "alpha" | "beta" | "gamma";
export type ProfileCategory = "demo" | "controller";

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
  /** Dot-path target consumed by a demo/controller mapper. */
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
  category: ProfileCategory;
  rules: MappingRule[];
}

export type ClientRole = "controller" | "host";

/** Couch co-op: each phone maps to a separate virtual Xbox pad. */
export type PlayerSlot = 1 | 2;

export type HelloMessage = {
  type: "hello";
  protocolVersion: number;
  code: string;
  deviceId: string;
  /** host = Blender/desktop listener; controller = phone */
  role?: ClientRole;
  /** Requested pad index; omit or "auto" = first free slot. */
  playerSlot?: PlayerSlot | "auto";
};

export type HelloAckMessage = {
  type: "hello_ack";
  ok: boolean;
  reason?: string;
  profileId?: string;
  profiles?: Array<Pick<MappingProfile, "id" | "name" | "category">>;
  /** Assigned Xbox pad index for this phone (1 or 2). */
  playerSlot?: PlayerSlot;
  /** Which slots are currently taken. */
  slots?: { 1: boolean; 2: boolean };
};

/** Phone asks to switch Player 1 / Player 2 after pairing. */
export type ClaimSlotMessage = {
  type: "claim_slot";
  playerSlot: PlayerSlot;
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
  slots?: { 1: boolean; 2: boolean };
};

/** Phone controller layout mode. */
export type PhoneControlMode = "gamepad" | "wheel" | "gyro" | "blender";

export const BLENDER_NAV_PROFILE_ID = "ctrl-blender-nav";
/** Desktop profile used when the phone is in Gamepad / Wheel / Gyro mode. */
export const GAMEPAD_PROFILE_ID = "ctrl-game-steer";

export function isBlenderNavProfile(id: string): boolean {
  return id === BLENDER_NAV_PROFILE_ID || id === "ctrl-blender-view";
}

export interface PadButtons {
  a: boolean;
  b: boolean;
  x: boolean;
  y: boolean;
  lb: boolean;
  rb: boolean;
  ls: boolean;
  rs: boolean;
  start: boolean;
  back: boolean;
  dpadUp: boolean;
  dpadDown: boolean;
  dpadLeft: boolean;
  dpadRight: boolean;
}

/** Full touch/gyro gamepad snapshot from the phone app. */
export type PadStateMessage = {
  type: "pad_state";
  t: number;
  mode: PhoneControlMode;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  leftTrigger: number;
  rightTrigger: number;
  /** Steering wheel angle −1…1 (wheel mode). */
  wheel?: number;
  buttons: Partial<PadButtons>;
  /** Which virtual pad this frame drives (defaults to bridge-assigned slot). */
  playerSlot?: PlayerSlot;
};

/**
 * Phone orientation relative to Calibrate.
 * Prefer quaternion (qw..qz) — continuous across XY/YZ/XZ plane crossings.
 * x/y/z Euler degrees are a readout / fallback only (can still gimbal near poles).
 */
export type ObjectOrientMessage = {
  type: "object_orient";
  t: number;
  x: number;
  y: number;
  z: number;
  /** Relative unit quaternion (calibrate → current). */
  qw: number;
  qx: number;
  qy: number;
  qz: number;
  /** Increments each time the user taps Calibrate. */
  calibrateSeq: number;
  active: boolean;
};

export type ProtocolMessage =
  | HelloMessage
  | HelloAckMessage
  | MotionMessage
  | ProfileSelectMessage
  | CalibrateMessage
  | StatusMessage
  | PadStateMessage
  | ObjectOrientMessage
  | ClaimSlotMessage;

export const DEFAULT_PAD_BUTTONS: PadButtons = {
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
};

/** Stick/trigger targets for the virtual Xbox pad (−1…1 sticks, 0…1 triggers). */
export const PAD_TARGETS = [
  "pad.leftX",
  "pad.leftY",
  "pad.rightX",
  "pad.rightY",
  "pad.leftTrigger",
  "pad.rightTrigger",
] as const;

export type PadTarget = (typeof PAD_TARGETS)[number];

export const PROFILES: MappingProfile[] = [
  {
    id: BLENDER_NAV_PROFILE_ID,
    name: "Blender Object",
    category: "controller",
    description:
      "Phone orientation drives the active Blender object (install GestureDock addon). Calibrate = (0,0,0) relative neutral.",
    rules: [
      { source: "beta", target: "object.orient.x", scale: 1, deadzone: 0.5, clamp: 180 },
      { source: "gamma", target: "object.orient.y", scale: 1, deadzone: 0.5, clamp: 90 },
      { source: "alpha", target: "object.orient.z", scale: 1, deadzone: 1, clamp: 180 },
    ],
  },
  {
    id: "ctrl-game-steer",
    name: "Game Steer",
    category: "controller",
    description: "Tilt to steer/pitch — left stick for racing, flight, and twin-stick style games",
    rules: [
      { source: "gamma", target: "pad.leftX", scale: 1 / 35, deadzone: 3, clamp: 35 },
      { source: "beta", target: "pad.leftY", scale: 1 / 35, deadzone: 3, clamp: 35 },
      { source: "alpha", target: "pad.rightTrigger", scale: 1 / 90, deadzone: 8, clamp: 90 },
    ],
  },
  {
    id: "ctrl-3d-orbit",
    name: "3D Orbit",
    category: "controller",
    description: "Tilt/twist as right-stick orbit — works in games and 3D tools that bind look axes",
    rules: [
      { source: "gamma", target: "pad.rightX", scale: 1 / 40, deadzone: 2, clamp: 40 },
      { source: "beta", target: "pad.rightY", scale: 1 / 40, deadzone: 2, clamp: 40 },
      { source: "alpha", target: "pad.leftX", scale: 1 / 60, deadzone: 5, clamp: 60 },
    ],
  },
  {
    id: "demo-3d-rotate",
    name: "3D Rotate",
    category: "demo",
    description: "Tilt and twist the phone to rotate a 3D model (in-app demo)",
    rules: [
      { source: "beta", target: "model.rotation.x", scale: Math.PI / 180, deadzone: 2, clamp: 60 },
      { source: "gamma", target: "model.rotation.y", scale: Math.PI / 180, deadzone: 2, clamp: 60 },
      { source: "alpha", target: "model.rotation.z", scale: Math.PI / 180, deadzone: 4, clamp: 90 },
    ],
  },
  {
    id: "demo-timeline",
    name: "Timeline Scrub",
    category: "demo",
    description: "Tilt left/right to scrub a timeline playhead (in-app demo)",
    rules: [
      { source: "gamma", target: "timeline.rate", scale: 1 / 45, deadzone: 4, clamp: 45 },
      { source: "beta", target: "timeline.fine", scale: 1 / 90, deadzone: 6, clamp: 30 },
    ],
  },
];

export function getProfile(id: string): MappingProfile | undefined {
  return PROFILES.find((p) => p.id === id);
}

export function isControllerProfile(id: string): boolean {
  return getProfile(id)?.category === "controller";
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
