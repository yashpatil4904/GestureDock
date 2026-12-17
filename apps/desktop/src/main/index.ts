import { app, BrowserWindow, globalShortcut, ipcMain } from "electron";
import { join } from "node:path";
import {
  BRIDGE_WS_PATH,
  CLEARTEXT_BRIDGE_PORT,
  DEFAULT_BRIDGE_PORT,
  PROFILES,
  isControllerProfile,
  type MotionMessage,
  type PadStateMessage,
} from "@gesturedock/protocol";
import { BridgeServer, type BridgeSnapshot } from "./bridgeServer";
import { loadOrCreateDevCerts } from "./certs";
import { ControllerHost } from "./controllerHost";
import { getLanIPv4 } from "./lan";

let mainWindow: BrowserWindow | null = null;
let bridge: BridgeServer | null = null;
let latestSnapshot: BridgeSnapshot | null = null;
const controller = new ControllerHost();

function phonePairUrl(code: string, lanIp: string, bridgePort: number): string {
  return `https://${lanIp}:${bridgePort}/?code=${encodeURIComponent(code)}`;
}

function nativeWsUrl(lanIp: string, cleartextPort: number): string {
  return `ws://${lanIp}:${cleartextPort}${BRIDGE_WS_PATH}`;
}

function enrichSnapshot(snapshot: BridgeSnapshot) {
  const lanIp = getLanIPv4();
  return {
    ...snapshot,
    lanIp,
    phoneUrl: phonePairUrl(snapshot.code, lanIp, snapshot.port),
    nativeWsUrl: nativeWsUrl(lanIp, snapshot.cleartextPort),
    profiles: profilePayload(),
  };
}

function profilePayload() {
  return PROFILES.map(({ id, name, description, category }) => ({
    id,
    name,
    description,
    category,
  }));
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "GestureDock",
    backgroundColor: "#0b1220",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function pushMotion(motion: MotionMessage): void {
  const ctrl = controller.onMotion(motion);
  mainWindow?.webContents.send("gesturedock:motion", motion);
  mainWindow?.webContents.send("gesturedock:controller", ctrl);
}

function pushPadState(pad: PadStateMessage): void {
  const ctrl = controller.onPadState(pad);
  mainWindow?.webContents.send("gesturedock:controller", ctrl);
}

function pushSnapshot(snapshot: BridgeSnapshot): void {
  latestSnapshot = snapshot;
  controller.setProfile(snapshot.profileId);
  mainWindow?.webContents.send("gesturedock:snapshot", enrichSnapshot(snapshot));
  mainWindow?.webContents.send("gesturedock:controller", controller.getStatus());
}

function pushLog(line: string): void {
  mainWindow?.webContents.send("gesturedock:log", line);
}

async function startBridge(): Promise<void> {
  const lanIp = getLanIPv4();
  const tls = await loadOrCreateDevCerts(join(app.getPath("userData"), "certs"), lanIp);
  bridge = new BridgeServer(
    {
      onMotion: pushMotion,
      onPadState: pushPadState,
      onObjectOrient: (orient) => {
        if (orient.active) {
          mainWindow?.webContents.send("gesturedock:orient", orient);
        }
      },
      onSnapshot: pushSnapshot,
      onLog: pushLog,
    },
    tls,
  );
  const snapshot = await bridge.start(DEFAULT_BRIDGE_PORT);
  pushSnapshot(snapshot);
  pushLog(`Safari/PWA: ${phonePairUrl(snapshot.code, lanIp, snapshot.port)}`);
  pushLog(`Native app WS: ${nativeWsUrl(lanIp, snapshot.cleartextPort)}`);
}

function registerIpc(): void {
  ipcMain.handle("gesturedock:get-bootstrap", () => {
    const snapshot = latestSnapshot ?? {
      port: DEFAULT_BRIDGE_PORT,
      cleartextPort: CLEARTEXT_BRIDGE_PORT,
      code: "----",
      profileId: PROFILES[0]?.id ?? "ctrl-blender-nav",
      linked: false,
      clientCount: 0,
    };
    return {
      ...enrichSnapshot(snapshot),
      controller: controller.getStatus(),
    };
  });

  ipcMain.handle("gesturedock:rotate-code", () => {
    if (!bridge) return null;
    const snapshot = bridge.rotateCode();
    pushSnapshot(snapshot);
    return snapshot;
  });

  ipcMain.handle("gesturedock:set-profile", (_event, profileId: string) => {
    if (!bridge) return null;
    if (isControllerProfile(profileId)) {
      // Switching into controller mode should not stay armed accidentally from a prior session feel —
      // keep arm state but reset axes via setProfile.
    }
    const snapshot = bridge.setProfile(profileId);
    controller.setProfile(profileId);
    pushSnapshot(snapshot);
    return { snapshot, controller: controller.getStatus() };
  });

  ipcMain.handle("gesturedock:set-armed", (_event, armed: boolean) => {
    const status = controller.setArmed(armed);
    pushLog(armed ? "Controller ARMED — driving OS / virtual pad" : "Controller disarmed");
    mainWindow?.webContents.send("gesturedock:controller", status);
    return status;
  });

  ipcMain.handle("gesturedock:set-sensitivity", (_event, value: number) => {
    const status = controller.setSensitivity(value);
    mainWindow?.webContents.send("gesturedock:controller", status);
    return status;
  });

  ipcMain.handle("gesturedock:get-controller", () => controller.getStatus());
}

app.whenReady().then(async () => {
  registerIpc();
  const padStatus = controller.init();
  createWindow();

  if (padStatus.connected) {
    pushLog("ViGEm virtual Xbox controller ready — games should see an Xbox 360 pad");
  } else {
    pushLog(
      padStatus.error ??
        "ViGEm unavailable — armed mode uses mouse/keys fallback. Install ViGEmBus if missing.",
    );
  }

  try {
    await startBridge();
  } catch (error) {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    console.error("[GestureDock] Failed to start bridge:", message);
    pushLog(`Failed to start bridge: ${error instanceof Error ? error.message : String(error)}`);
  }

  globalShortcut.register("CommandOrControl+Shift+G", () => {
    const next = !controller.getStatus().armed;
    const status = controller.setArmed(next);
    pushLog(next ? "Armed via hotkey" : "Disarmed via hotkey");
    mainWindow?.webContents.send("gesturedock:controller", status);
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  controller.dispose();
});

app.on("window-all-closed", async () => {
  await bridge?.stop();
  controller.dispose();
  if (process.platform !== "darwin") app.quit();
});
