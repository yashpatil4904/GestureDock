import { createReadStream, existsSync, statSync } from "node:fs";
import {
  createServer as createHttpServer,
  request as httpRequest,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from "node:http";
import { extname, resolve, sep } from "node:path";
import { createServer as createHttpsServer, type Server as HttpsServer } from "node:https";
import { WebSocketServer, type WebSocket } from "ws";
import {
  BRIDGE_WS_PATH,
  CLEARTEXT_BRIDGE_PORT,
  DEFAULT_BRIDGE_PORT,
  PROFILES,
  PROTOCOL_VERSION,
  decodeMessage,
  encodeMessage,
  generatePairingCode,
  type ClientRole,
  type MotionMessage,
  type ObjectOrientMessage,
  type PadStateMessage,
  type PlayerSlot,
  type ProtocolMessage,
} from "@gesturedock/protocol";
import type { TlsMaterial } from "./certs";

export interface BridgeSnapshot {
  port: number;
  cleartextPort: number;
  code: string;
  profileId: string;
  linked: boolean;
  clientCount: number;
  slots: { 1: boolean; 2: boolean };
}

export interface OrientPayload {
  active: boolean;
  t: number;
  x: number;
  y: number;
  z: number;
  qw: number;
  qx: number;
  qy: number;
  qz: number;
  calibrateSeq: number;
}

export interface BridgeServerHandlers {
  onMotion: (motion: MotionMessage) => void;
  onPadState?: (pad: PadStateMessage, slot: PlayerSlot) => void;
  onObjectOrient?: (orient: ObjectOrientMessage) => void;
  onSlotReleased?: (slot: PlayerSlot) => void;
  onSnapshot: (snapshot: BridgeSnapshot) => void;
  onLog?: (line: string) => void;
}

interface ClientState {
  deviceId: string;
  paired: boolean;
  role: ClientRole;
  playerSlot: PlayerSlot | null;
}

const PHONE_VITE_PORT = 5174;

export class BridgeServer {
  private httpsServer: HttpsServer | null = null;
  private cleartextServer: HttpServer | null = null;
  private wssSecure: WebSocketServer | null = null;
  private wssClear: WebSocketServer | null = null;
  private code = generatePairingCode();
  private profileId = PROFILES[0]?.id ?? "ctrl-blender-nav";
  private clients = new Map<WebSocket, ClientState>();
  private port = DEFAULT_BRIDGE_PORT;
  private cleartextPort = CLEARTEXT_BRIDGE_PORT;
  private handlers: BridgeServerHandlers;
  private tls: TlsMaterial;
  private phoneUiDir: string | null;
  private latestOrient: OrientPayload = {
    active: false,
    t: 0,
    x: 0,
    y: 0,
    z: 0,
    qw: 1,
    qx: 0,
    qy: 0,
    qz: 0,
    calibrateSeq: 0,
  };

  constructor(handlers: BridgeServerHandlers, tls: TlsMaterial, phoneUiDir?: string) {
    this.handlers = handlers;
    this.tls = tls;
    this.phoneUiDir = phoneUiDir ?? null;
  }

  get snapshot(): BridgeSnapshot {
    const paired = [...this.clients.values()].filter(
      (c) => c.paired && c.role === "controller",
    ).length;
    return {
      port: this.port,
      cleartextPort: this.cleartextPort,
      code: this.code,
      profileId: this.profileId,
      linked: paired > 0,
      clientCount: paired,
      slots: this.slotOccupancy(),
    };
  }

  private slotOccupancy(): { 1: boolean; 2: boolean } {
    const taken = { 1: false, 2: false };
    for (const state of this.clients.values()) {
      if (!state.paired || state.role !== "controller" || !state.playerSlot) continue;
      taken[state.playerSlot] = true;
    }
    return taken;
  }

  /** Drop a previous socket for this phone and return the slot it held. */
  private reclaimDeviceSlot(socket: WebSocket, deviceId: string): PlayerSlot | null {
    if (!deviceId) return null;
    let reclaimed: PlayerSlot | null = null;
    for (const [other, state] of this.clients) {
      if (other === socket || state.deviceId !== deviceId || state.role !== "controller") continue;
      if (state.playerSlot === 1 || state.playerSlot === 2) reclaimed = state.playerSlot;
      state.paired = false;
      state.playerSlot = null;
      try {
        other.close();
      } catch {
        // close handler releases nothing once the slot is cleared
      }
    }
    return reclaimed;
  }

  private assignSlot(requested: PlayerSlot | "auto" | undefined): PlayerSlot | null {
    const taken = this.slotOccupancy();
    if (requested === 1 || requested === 2) {
      return taken[requested] ? null : requested;
    }
    if (!taken[1]) return 1;
    if (!taken[2]) return 2;
    return null;
  }

  getOrient(): OrientPayload {
    return { ...this.latestOrient };
  }

  setOrient(orient: OrientPayload): void {
    this.latestOrient = { ...orient };
  }

  async start(port = DEFAULT_BRIDGE_PORT): Promise<BridgeSnapshot> {
    if (this.httpsServer) return this.snapshot;

    this.port = port;
    this.cleartextPort = CLEARTEXT_BRIDGE_PORT;

    this.httpsServer = createHttpsServer({ key: this.tls.key, cert: this.tls.cert }, (req, res) => {
      if (this.serveApi(req, res, true)) return;
      this.servePhoneUi(req, res);
    });

    this.cleartextServer = createHttpServer((req, res) => {
      if (this.serveApi(req, res, false)) return;
      // Phone browsers can open this HTTP page without trusting the LAN certificate.
      this.servePhoneUi(req, res);
    });

    this.wssSecure = new WebSocketServer({ server: this.httpsServer, path: BRIDGE_WS_PATH });
    this.wssClear = new WebSocketServer({ server: this.cleartextServer, path: BRIDGE_WS_PATH });
    this.bindSocketServer(this.wssSecure);
    this.bindSocketServer(this.wssClear);

    await new Promise<void>((resolve, reject) => {
      this.httpsServer!.once("error", reject);
      this.httpsServer!.listen(port, "0.0.0.0", () => resolve());
    });

    await new Promise<void>((resolve, reject) => {
      this.cleartextServer!.once("error", reject);
      this.cleartextServer!.listen(this.cleartextPort, "0.0.0.0", () => resolve());
    });

    this.emitSnapshot();
    this.handlers.onLog?.(
      `HTTPS :${port} + cleartext WS :${this.cleartextPort} (path ${BRIDGE_WS_PATH})`,
    );
    return this.snapshot;
  }

  private serveApi(req: IncomingMessage, res: ServerResponse, https: boolean): boolean {
    const url = req.url ?? "/";
    if (url.startsWith("/health")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, https, ...this.snapshot }));
      return true;
    }
    if (url.startsWith("/orient")) {
      res.writeHead(200, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(this.latestOrient));
      return true;
    }
    return false;
  }

  private servePhoneUi(req: IncomingMessage, res: ServerResponse): void {
    const remote = req.socket.remoteAddress ?? "";
    if (remote && !remote.includes("127.0.0.1") && remote !== "::1") {
      this.handlers.onLog?.(`Phone page ${req.method ?? "GET"} ${req.url ?? "/"} from ${remote}`);
    }
    if (this.phoneUiDir && serveBuiltPhoneUi(this.phoneUiDir, req, res)) return;
    proxyToPhoneUi(req, res, this.handlers.onLog);
  }

  private bindSocketServer(wss: WebSocketServer): void {
    wss.on("connection", (socket, req) => {
      const remote = req.socket.remoteAddress ?? "";
      this.clients.set(socket, {
        deviceId: "",
        paired: false,
        role: "controller",
        playerSlot: null,
      });
      this.handlers.onLog?.(`Socket connected from ${remote || "unknown"}`);

      socket.on("message", (data) => {
        const raw = typeof data === "string" ? data : data.toString("utf8");
        const message = decodeMessage(raw);
        if (!message) return;
        this.handleMessage(socket, message, remote);
      });

      socket.on("close", () => {
        const leaving = this.clients.get(socket);
        this.clients.delete(socket);
        if (leaving?.playerSlot) {
          this.handlers.onSlotReleased?.(leaving.playerSlot);
          this.handlers.onLog?.(
            `Player ${leaving.playerSlot} disconnected (${leaving.deviceId.slice(0, 8)}…)`,
          );
        }
        this.emitSnapshot();
        this.broadcastStatus();
      });
    });
  }

  async stop(): Promise<void> {
    for (const socket of this.clients.keys()) {
      socket.close();
    }
    this.clients.clear();

    await Promise.all([
      new Promise<void>((resolve) => {
        this.wssSecure?.close(() => resolve());
        if (!this.wssSecure) resolve();
      }),
      new Promise<void>((resolve) => {
        this.wssClear?.close(() => resolve());
        if (!this.wssClear) resolve();
      }),
    ]);

    await Promise.all([
      new Promise<void>((resolve, reject) => {
        if (!this.httpsServer) return resolve();
        this.httpsServer.close((err) => {
          if (err && (err as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING") reject(err);
          else resolve();
        });
      }),
      new Promise<void>((resolve, reject) => {
        if (!this.cleartextServer) return resolve();
        this.cleartextServer.close((err) => {
          if (err && (err as NodeJS.ErrnoException).code !== "ERR_SERVER_NOT_RUNNING") reject(err);
          else resolve();
        });
      }),
    ]);

    this.httpsServer = null;
    this.cleartextServer = null;
    this.wssSecure = null;
    this.wssClear = null;
  }

  rotateCode(): BridgeSnapshot {
    this.code = generatePairingCode();
    for (const [socket, state] of this.clients) {
      if (state.paired) {
        this.send(socket, {
          type: "hello_ack",
          ok: false,
          reason: "Pairing code rotated — reconnect",
        });
        socket.close();
      }
    }
    this.emitSnapshot();
    return this.snapshot;
  }

  setProfile(profileId: string): BridgeSnapshot {
    if (!PROFILES.some((p) => p.id === profileId)) return this.snapshot;
    this.profileId = profileId;
    this.broadcast({ type: "profile_select", profileId });
    this.broadcastStatus();
    this.emitSnapshot();
    return this.snapshot;
  }

  private handleMessage(socket: WebSocket, message: ProtocolMessage, remote: string): void {
    const state = this.clients.get(socket);
    if (!state) return;

    if (message.type === "hello") {
      if (message.protocolVersion !== PROTOCOL_VERSION) {
        this.send(socket, {
          type: "hello_ack",
          ok: false,
          reason: `Unsupported protocol v${message.protocolVersion}`,
        });
        socket.close();
        return;
      }

      const role: ClientRole = message.role === "host" ? "host" : "controller";
      const localHost =
        role === "host" &&
        (remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1");
      const codeOk = message.code.trim().toUpperCase() === this.code;

      if (role === "controller" && !codeOk) {
        this.send(socket, {
          type: "hello_ack",
          ok: false,
          reason: "Invalid pairing code",
        });
        this.handlers.onLog?.("Pairing rejected — bad code");
        socket.close();
        return;
      }

      if (role === "host" && !localHost && !codeOk) {
        this.send(socket, {
          type: "hello_ack",
          ok: false,
          reason: "Host clients must be localhost or use the pairing code",
        });
        socket.close();
        return;
      }

      state.role = role;
      state.deviceId = message.deviceId;

      if (role === "controller") {
        const reclaimed = this.reclaimDeviceSlot(socket, message.deviceId);
        const requested =
          message.playerSlot === 1 || message.playerSlot === 2
            ? message.playerSlot
            : reclaimed ?? message.playerSlot;
        const slot = this.assignSlot(requested);
        if (!slot) {
          this.send(socket, {
            type: "hello_ack",
            ok: false,
            reason: "Both Player 1 and Player 2 are taken",
            slots: this.slotOccupancy(),
          });
          this.handlers.onLog?.("Pairing rejected — no free player slot");
          socket.close();
          return;
        }
        state.paired = true;
        state.playerSlot = slot;
        this.send(socket, {
          type: "hello_ack",
          ok: true,
          profileId: this.profileId,
          profiles: PROFILES.map(({ id, name, category }) => ({ id, name, category })),
          playerSlot: slot,
          slots: this.slotOccupancy(),
        });
        this.handlers.onLog?.(
          `Paired phone ${message.deviceId.slice(0, 8)}… as Player ${slot}`,
        );
      } else {
        state.paired = true;
        state.playerSlot = null;
        this.send(socket, {
          type: "hello_ack",
          ok: true,
          profileId: this.profileId,
          profiles: PROFILES.map(({ id, name, category }) => ({ id, name, category })),
          slots: this.slotOccupancy(),
        });
        this.handlers.onLog?.(`Host linked (${message.deviceId})`);
      }

      this.emitSnapshot();
      this.broadcastStatus();
      return;
    }

    if (!state.paired) {
      this.send(socket, {
        type: "hello_ack",
        ok: false,
        reason: "Send hello first",
      });
      return;
    }

    if (message.type === "claim_slot" && state.role === "controller") {
      const wanted = message.playerSlot;
      const taken = this.slotOccupancy();
      const mine = state.playerSlot;
      if (mine === wanted) {
        this.send(socket, {
          type: "hello_ack",
          ok: true,
          profileId: this.profileId,
          playerSlot: wanted,
          slots: taken,
        });
        return;
      }
      if (taken[wanted] && mine !== wanted) {
        this.send(socket, {
          type: "hello_ack",
          ok: false,
          reason: `Player ${wanted} is already taken`,
          playerSlot: mine ?? undefined,
          slots: taken,
        });
        return;
      }
      const previous = state.playerSlot;
      state.playerSlot = wanted;
      if (previous && previous !== wanted) {
        this.handlers.onSlotReleased?.(previous);
      }
      this.send(socket, {
        type: "hello_ack",
        ok: true,
        profileId: this.profileId,
        playerSlot: wanted,
        slots: this.slotOccupancy(),
      });
      this.handlers.onLog?.(
        `Phone ${state.deviceId.slice(0, 8)}… switched to Player ${wanted}`,
      );
      this.emitSnapshot();
      this.broadcastStatus();
      return;
    }

    if (message.type === "motion") {
      this.handlers.onMotion(message);
      return;
    }

    if (message.type === "object_orient") {
      this.latestOrient = {
        active: message.active,
        t: message.t,
        x: message.x,
        y: message.y,
        z: message.z,
        qw: message.qw,
        qx: message.qx,
        qy: message.qy,
        qz: message.qz,
        calibrateSeq: message.calibrateSeq,
      };
      this.handlers.onObjectOrient?.(message);
      return;
    }

    if (message.type === "pad_state") {
      const slot = state.playerSlot ?? message.playerSlot ?? 1;
      this.handlers.onPadState?.({ ...message, playerSlot: slot }, slot);
      return;
    }

    if (message.type === "calibrate") {
      this.latestOrient = {
        ...this.latestOrient,
        calibrateSeq: this.latestOrient.calibrateSeq + 1,
        x: 0,
        y: 0,
        z: 0,
        qw: 1,
        qx: 0,
        qy: 0,
        qz: 0,
        active: true,
        t: Date.now(),
      };
      this.handlers.onLog?.("Phone calibrated — object orient zeroed");
      return;
    }

    if (message.type === "profile_select") {
      this.setProfile(message.profileId);
    }
  }

  private broadcastStatus(): void {
    this.broadcast({
      type: "status",
      linked: this.snapshot.linked,
      profileId: this.profileId,
      clientCount: this.snapshot.clientCount,
      slots: this.snapshot.slots,
    });
  }

  private broadcast(message: ProtocolMessage): void {
    for (const [socket, state] of this.clients) {
      if (!state.paired) continue;
      this.send(socket, message);
    }
  }

  private send(socket: WebSocket, message: ProtocolMessage): void {
    if (socket.readyState === socket.OPEN) {
      socket.send(encodeMessage(message));
    }
  }

  private emitSnapshot(): void {
    this.handlers.onSnapshot(this.snapshot);
  }
}

const PHONE_UI_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function serveBuiltPhoneUi(root: string, req: IncomingMessage, res: ServerResponse): boolean {
  const indexPath = resolve(root, "index.html");
  if (!existsSync(indexPath)) return false;

  const rawPath = (req.url ?? "/").split("?")[0] || "/";
  let decoded = "/";
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    decoded = "/";
  }
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const rootResolved = resolve(root);
  let filePath = resolve(rootResolved, relative);
  if (filePath !== rootResolved && !filePath.startsWith(rootResolved + sep)) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return true;
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    if (extname(relative)) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return true;
    }
    filePath = indexPath;
  }

  const type = PHONE_UI_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream";
  res.writeHead(200, {
    "content-type": type,
    "cache-control": "no-store",
  });
  createReadStream(filePath).pipe(res);
  return true;
}

function proxyToPhoneUi(
  req: IncomingMessage,
  res: ServerResponse,
  onLog?: (line: string) => void,
): void {
  const proxyReq = httpRequest(
    {
      hostname: "127.0.0.1",
      port: PHONE_VITE_PORT,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `127.0.0.1:${PHONE_VITE_PORT}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on("error", () => {
    onLog?.("Phone UI proxy failed — is vite on :5174 running?");
    res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end("Phone UI is not running. Keep `pnpm dev` running (phone vite on port 5174).");
  });

  req.pipe(proxyReq);
}
