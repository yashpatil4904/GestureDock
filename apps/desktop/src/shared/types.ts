import type { MotionMessage, ProfileCategory } from "@gesturedock/protocol";

export interface DesktopProfileInfo {
  id: string;
  name: string;
  description?: string;
  category: ProfileCategory;
}

export interface DesktopSnapshot {
  port: number;
  cleartextPort: number;
  code: string;
  profileId: string;
  linked: boolean;
  clientCount: number;
  slots: { 1: boolean; 2: boolean };
  lanIp: string;
  phoneUrl: string;
  /** HTTPS LAN page — needed for iPhone motion sensors. */
  phoneHttpsUrl: string;
  /** Cleartext WS URL for native Capacitor apps. */
  nativeWsUrl: string;
  /** Amplify HTTPS UI — join this room code over cloud WSS (WAN / judges). */
  cloudPhoneUrl: string;
  cloudWsUrl: string;
  cloudLinked: boolean;
  cloudError: string | null;
  profiles: DesktopProfileInfo[];
}

export interface PadAxesView {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  leftTrigger: number;
  rightTrigger: number;
}

export interface PadButtonsView {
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

export interface SlotStatusView {
  connected: boolean;
  armed: boolean;
  active: boolean;
  axes: PadAxesView;
  buttons: PadButtonsView;
  phoneMode: "gamepad" | "wheel" | "gyro" | "blender" | null;
  xInputIndex: number | null;
}

export interface ControllerStatusView {
  driverOk: boolean;
  connected: boolean;
  armed: boolean;
  error: string | null;
  axes: PadAxesView;
  buttons: PadButtonsView;
  outputMode: "vigem" | "vigem+keys" | "fallback-mouse-keys" | "blender-object" | "idle";
  sensitivity: number;
  profileId: string;
  phoneMode: "gamepad" | "wheel" | "gyro" | "blender" | null;
  blenderOrbiting: boolean;
  focusSlot: 1 | 2;
  slots: { 1: SlotStatusView; 2: SlotStatusView };
}

export type { MotionMessage };
