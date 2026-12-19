import { app, BrowserWindow, globalShortcut, ipcMain } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  BRIDGE_WS_PATH,
  CLEARTEXT_BRIDGE_PORT,
  DEFAULT_BRIDGE_PORT,
  PROFILES,
  isControllerProfile,
  type MotionMessage,
  type PadStateMessage,
  type PlayerSlot,
} from "@gesturedock/protocol";
import { BridgeServer, type BridgeSnapshot } from "./bridgeServer";
import { loadOrCreateDevCerts } from "./certs";
import { cloudPhoneUrl, DEFAULT_CLOUD_WS } from "./cloudConfig";
import { CloudHost, type CloudHostStatus } from "./cloudHost";
import { ControllerHost } from "./controllerHost";
import { getLanIPv4 } from "./lan";

const hasSingleInstanceLock = app.requestSingleInstanceLock();

let mainWindow: BrowserWindow | null = null;
let bridge: BridgeServer | null = null;
let cloudHost: CloudHost | null = null;
let latestSnapshot: BridgeSnapshot | null = null;
let latestCloud: CloudHostStatus | null = null;
const controller = new ControllerHost();

function phonePairUrl(code: string, lanIp: string, cleartextPort: number): string {
  return `http://${lanIp}:${cleartextPort}/?code=${encodeURIComponent(code)}`;
}

function phoneSensorUrl(code: string, lanIp: string, bridgePort: number): string {
  return `https://${lanIp}:${bridgePort}/?code=${encodeURIComponent(code)}`;
}

function nativeWsUrl(lanIp: string, cleartextPort: number): string {
  return `ws://${lanIp}:${cleartextPort}${BRIDGE_WS_PATH}`;
}

function resolvePhoneUiDir(): string {
  const candidates = [
    join(process.resourcesPath ?? "", "phone"),
    join(app.getAppPath(), "..", "phone", "dist"),
    join(__dirname, "..", "..", "..", "phone", "dist"),
  ];
  return candidates.find((dir) => existsSync(join(dir, "index.html"))) ?? candidates[1];
}

function enrichSnapshot(snapshot: BridgeSnapshot) {
  const lanIp = getLanIPv4();
  const cloud = latestCloud ?? cloudHost?.getStatus() ?? null;
  return {
    ...snapshot,
    lanIp,
    phoneUrl: phonePairUrl(snapshot.code, lanIp, snapshot.cleartextPort),
    phoneHttpsUrl: phoneSensorUrl(snapshot.code, lanIp, snapshot.port),
    nativeWsUrl: nativeWsUrl(lanIp, snapshot.cleartextPort),
    cloudPhoneUrl: cloudPhoneUrl(snapshot.code),
    cloudWsUrl: cloud?.url ?? DEFAULT_CLOUD_WS,
    cloudLinked: Boolean(cloud?.connected),
    cloudError: cloud?.error ?? null,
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

function pushPadState(pad: PadStateMessage, slot: PlayerSlot): void {
  const before = controller.getStatus().slots[slot]?.connected;
  const ctrl = controller.onPadState(pad, slot);
  if (!before && ctrl.slots[slot]?.connected) {
    const xi = ctrl.slots[slot].xInputIndex;
    pushLog(
      `ViGEm Player ${slot} plugged${xi != null ? ` (XInput #${xi})` : ""} — in Xbox/Brawlhalla, press A on each pad to join separate slots`,
    );
  }
  mainWindow?.webContents.send("gesturedock:controller", ctrl);
}

function pushSlotReleased(slot: PlayerSlot): void {
  const ctrl = controller.releaseSlot(slot);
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

function syncCloudRoom(code: string): void {
  cloudHost?.setRoom(code);
}

async function startBridge(): Promise<void> {
  const lanIp = getLanIPv4();
  const tls = await loadOrCreateDevCerts(join(app.getPath("userData"), "certs"), lanIp);

  cloudHost = new CloudHost({
    onPadState: pushPadState,
    onMotion: pushMotion,
    onObjectOrient: (orient) => {
      if (orient.active) {
        mainWindow?.webContents.send("gesturedock:orient", orient);
      }
    },
    onPeerLeft: pushSlotReleased,
    onProfileSelect: (profileId) => {
      bridge?.setProfile(profileId);
      controller.setProfile(profileId);
      if (latestSnapshot) pushSnapshot({ ...latestSnapshot, profileId });
    },
    onStatus: (status) => {
      latestCloud = status;
      if (latestSnapshot) {
        mainWindow?.webContents.send("gesturedock:snapshot", enrichSnapshot(latestSnapshot));
      }
    },
    onLog: pushLog,
  });

  bridge = new BridgeServer(
    {
      onMotion: pushMotion,
      onPadState: pushPadState,
      onSlotReleased: pushSlotReleased,
      onObjectOrient: (orient) => {
        if (orient.active) {
          mainWindow?.webContents.send("gesturedock:orient", orient);
        }
      },
      onSnapshot: (snapshot) => {
        pushSnapshot(snapshot);
        syncCloudRoom(snapshot.code);
      },
      onLog: pushLog,
    },
    tls,
    resolvePhoneUiDir(),
  );
  const snapshot = await bridge.start(DEFAULT_BRIDGE_PORT);
  pushSnapshot(snapshot);
  syncCloudRoom(snapshot.code);
  pushLog(`LAN phone page: ${phonePairUrl(snapshot.code, lanIp, snapshot.cleartextPort)}`);
  pushLog(`LAN HTTPS sensors: ${phoneSensorUrl(snapshot.code, lanIp, snapshot.port)}`);
  pushLog(`Native app WS: ${nativeWsUrl(lanIp, snapshot.cleartextPort)}`);
  pushLog(`Cloud (Amplify): ${cloudPhoneUrl(snapshot.code)}`);
  pushLog("Co-op: two phones → Player 1 + Player 2 (separate Xbox pads)");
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
      slots: { 1: false, 2: false },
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
    syncCloudRoom(snapshot.code);
    return snapshot;
  });

  ipcMain.handle("gesturedock:set-profile", (_event, profileId: string) => {
    if (!bridge) return null;
    if (isControllerProfile(profileId)) {
      // keep arm state; setProfile resets axes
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

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  registerIpc();
  const padStatus = controller.init();
  createWindow();

  if (padStatus.connected) {
    const xi = padStatus.slots[1].xInputIndex;
    pushLog(
      `ViGEm P1 ready${xi != null ? ` (XInput #${xi})` : ""} — P2 plugs when second phone joins (helps Xbox not merge both as Player 1)`,
    );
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
  cloudHost?.stop();
  controller.dispose();
});

app.on("window-all-closed", async () => {
  cloudHost?.stop();
  await bridge?.stop();
  controller.dispose();
  if (process.platform !== "darwin") app.quit();
});
