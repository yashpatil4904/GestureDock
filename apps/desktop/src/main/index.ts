import { app, BrowserWindow, ipcMain } from "electron";
import { join } from "node:path";
import {
  BRIDGE_WS_PATH,
  DEFAULT_BRIDGE_PORT,
  PROFILES,
  type MotionMessage,
} from "@gesturedock/protocol";
import { BridgeServer, type BridgeSnapshot } from "./bridgeServer";
import { loadOrCreateDevCerts } from "./certs";
import { getLanIPv4 } from "./lan";

let mainWindow: BrowserWindow | null = null;
let bridge: BridgeServer | null = null;
let latestSnapshot: BridgeSnapshot | null = null;

function phonePairUrl(code: string, lanIp: string, bridgePort: number): string {
  // Same HTTPS origin as WSS — required for iOS Safari sensors + no mixed-content block.
  return `https://${lanIp}:${bridgePort}/?code=${encodeURIComponent(code)}`;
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
  mainWindow?.webContents.send("gesturedock:motion", motion);
}

function pushSnapshot(snapshot: BridgeSnapshot): void {
  latestSnapshot = snapshot;
  const lanIp = getLanIPv4();
  mainWindow?.webContents.send("gesturedock:snapshot", {
    ...snapshot,
    lanIp,
    phoneUrl: phonePairUrl(snapshot.code, lanIp, snapshot.port),
    profiles: PROFILES.map(({ id, name, description }) => ({ id, name, description })),
  });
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
      onSnapshot: pushSnapshot,
      onLog: pushLog,
    },
    tls,
  );
  const snapshot = await bridge.start(DEFAULT_BRIDGE_PORT);
  pushSnapshot(snapshot);
  pushLog(`iOS: open ${phonePairUrl(snapshot.code, lanIp, snapshot.port)} and trust the certificate warning`);
  pushLog(`WebSocket path ${BRIDGE_WS_PATH} (wss)`);
}

function registerIpc(): void {
  ipcMain.handle("gesturedock:get-bootstrap", () => {
    const lanIp = getLanIPv4();
    const snapshot = latestSnapshot ?? {
      port: DEFAULT_BRIDGE_PORT,
      code: "----",
      profileId: PROFILES[0]?.id ?? "demo-3d-rotate",
      linked: false,
      clientCount: 0,
    };
    return {
      ...snapshot,
      lanIp,
      phoneUrl: phonePairUrl(snapshot.code, lanIp, snapshot.port),
      profiles: PROFILES.map(({ id, name, description }) => ({ id, name, description })),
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
    const snapshot = bridge.setProfile(profileId);
    pushSnapshot(snapshot);
    return snapshot;
  });
}

app.whenReady().then(async () => {
  registerIpc();
  createWindow();
  try {
    await startBridge();
  } catch (error) {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    console.error("[GestureDock] Failed to start bridge:", message);
    pushLog(`Failed to start bridge: ${error instanceof Error ? error.message : String(error)}`);
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", async () => {
  await bridge?.stop();
  if (process.platform !== "darwin") app.quit();
});
