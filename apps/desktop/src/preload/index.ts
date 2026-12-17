import { contextBridge, ipcRenderer } from "electron";
import type { DesktopSnapshot, MotionMessage } from "../shared/types";

const api = {
  getBootstrap: (): Promise<DesktopSnapshot> =>
    ipcRenderer.invoke("gesturedock:get-bootstrap"),
  rotateCode: (): Promise<DesktopSnapshot | null> =>
    ipcRenderer.invoke("gesturedock:rotate-code"),
  setProfile: (profileId: string): Promise<DesktopSnapshot | null> =>
    ipcRenderer.invoke("gesturedock:set-profile", profileId),
  onMotion: (handler: (motion: MotionMessage) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, motion: MotionMessage) => {
      handler(motion);
    };
    ipcRenderer.on("gesturedock:motion", listener);
    return () => ipcRenderer.removeListener("gesturedock:motion", listener);
  },
  onSnapshot: (handler: (snapshot: DesktopSnapshot) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: DesktopSnapshot) => {
      handler(snapshot);
    };
    ipcRenderer.on("gesturedock:snapshot", listener);
    return () => ipcRenderer.removeListener("gesturedock:snapshot", listener);
  },
  onLog: (handler: (line: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, line: string) => {
      handler(line);
    };
    ipcRenderer.on("gesturedock:log", listener);
    return () => ipcRenderer.removeListener("gesturedock:log", listener);
  },
};

contextBridge.exposeInMainWorld("gesturedock", api);

export type GestureDockApi = typeof api;
