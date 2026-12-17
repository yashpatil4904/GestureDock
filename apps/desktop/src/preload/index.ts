import { contextBridge, ipcRenderer } from "electron";
import type { ControllerStatusView, DesktopSnapshot, MotionMessage } from "../shared/types";

export type Bootstrap = DesktopSnapshot & { controller: ControllerStatusView };

const api = {
  getBootstrap: (): Promise<Bootstrap> => ipcRenderer.invoke("gesturedock:get-bootstrap"),
  rotateCode: (): Promise<DesktopSnapshot | null> => ipcRenderer.invoke("gesturedock:rotate-code"),
  setProfile: (
    profileId: string,
  ): Promise<{ snapshot: DesktopSnapshot; controller: ControllerStatusView } | null> =>
    ipcRenderer.invoke("gesturedock:set-profile", profileId),
  setArmed: (armed: boolean): Promise<ControllerStatusView> =>
    ipcRenderer.invoke("gesturedock:set-armed", armed),
  setSensitivity: (value: number): Promise<ControllerStatusView> =>
    ipcRenderer.invoke("gesturedock:set-sensitivity", value),
  getController: (): Promise<ControllerStatusView> =>
    ipcRenderer.invoke("gesturedock:get-controller"),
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
  onController: (handler: (status: ControllerStatusView) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: ControllerStatusView) => {
      handler(status);
    };
    ipcRenderer.on("gesturedock:controller", listener);
    return () => ipcRenderer.removeListener("gesturedock:controller", listener);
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
