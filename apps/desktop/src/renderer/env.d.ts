import type { DesktopSnapshot, MotionMessage } from "../shared/types";

export interface GestureDockApi {
  getBootstrap: () => Promise<DesktopSnapshot>;
  rotateCode: () => Promise<DesktopSnapshot | null>;
  setProfile: (profileId: string) => Promise<DesktopSnapshot | null>;
  onMotion: (handler: (motion: MotionMessage) => void) => () => void;
  onSnapshot: (handler: (snapshot: DesktopSnapshot) => void) => () => void;
  onLog: (handler: (line: string) => void) => () => void;
}

declare global {
  interface Window {
    gesturedock: GestureDockApi;
  }
}

export {};
