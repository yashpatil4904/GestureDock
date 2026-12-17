import type { ControllerStatusView, DesktopSnapshot, MotionMessage } from "../shared/types";

export interface GestureDockApi {
  getBootstrap: () => Promise<DesktopSnapshot & { controller: ControllerStatusView }>;
  rotateCode: () => Promise<DesktopSnapshot | null>;
  setProfile: (
    profileId: string,
  ) => Promise<{ snapshot: DesktopSnapshot; controller: ControllerStatusView } | null>;
  setArmed: (armed: boolean) => Promise<ControllerStatusView>;
  setSensitivity: (value: number) => Promise<ControllerStatusView>;
  getController: () => Promise<ControllerStatusView>;
  onMotion: (handler: (motion: MotionMessage) => void) => () => void;
  onSnapshot: (handler: (snapshot: DesktopSnapshot) => void) => () => void;
  onController: (handler: (status: ControllerStatusView) => void) => () => void;
  onLog: (handler: (line: string) => void) => () => void;
}

declare global {
  interface Window {
    gesturedock: GestureDockApi;
  }
}

export {};
