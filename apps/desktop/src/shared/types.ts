import type { MotionMessage } from "@gesturedock/protocol";

export interface DesktopProfileInfo {
  id: string;
  name: string;
  description?: string;
}

export interface DesktopSnapshot {
  port: number;
  code: string;
  profileId: string;
  linked: boolean;
  clientCount: number;
  lanIp: string;
  phoneUrl: string;
  profiles: DesktopProfileInfo[];
}

export type { MotionMessage };
