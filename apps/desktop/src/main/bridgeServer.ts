import {
  createServer as createHttpServer,
  request as httpRequest,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from "node:http";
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
  type MotionMessage,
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
}

export interface BridgeServerHandlers {
  onMotion: (motion: MotionMessage) => void;
  onPadState?: (pad: import("@gesturedock/protocol").PadStateMessage) => void;
  onSnapshot: (snapshot: BridgeSnapshot) => void;
  onLog?: (line: string) => void;
}

interface ClientState {
  deviceId: string;
  paired: boolean;
}

const PHONE_VITE_PORT = 5174;

export class BridgeServer {
  private httpsServer: HttpsServer | null = null;
  private cleartextServer: HttpServer | null = null;
  private wssSecure: WebSocketServer | null = null;
  private wssClear: WebSocketServer | null = null;
  private code = generatePairingCode();
  private profileId = PROFILES[0]?.id ?? "ctrl-game-steer";
  private clients = new Map<WebSocket, ClientState>();
  private port = DEFAULT_BRIDGE_PORT;
  private cleartextPort = CLEARTEXT_BRIDGE_PORT;
  private handlers: BridgeServerHandlers;
  private tls: TlsMaterial;

  constructor(handlers: BridgeServerHandlers, tls: TlsMaterial) {
    this.handlers = handlers;
    this.tls = tls;
  }

  get snapshot(): BridgeSnapshot {
    const paired = [...this.clients.values()].filter((c) => c.paired).length;
    return {
      port: this.port,
      cleartextPort: this.cleartextPort,
      code: this.code,
      profileId: this.profileId,
      linked: paired > 0,
      clientCount: paired,
    };
  }

  async start(port = DEFAULT_BRIDGE_PORT): Promise<BridgeSnapshot> {
    if (this.httpsServer) return this.snapshot;

    this.port = port;
    this.cleartextPort = CLEARTEXT_BRIDGE_PORT;

    this.httpsServer = createHttpsServer({ key: this.tls.key, cert: this.tls.cert }, (req, res) => {
      if (req.url?.startsWith("/health")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, https: true, ...this.snapshot }));
        return;
      }
      proxyToPhoneUi(req, res, this.handlers.onLog);
    });

    this.cleartextServer = createHttpServer((req, res) => {
      if (req.url?.startsWith("/health")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, https: false, ...this.snapshot }));
        return;
      }
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end("GestureDock cleartext bridge for native apps. Connect WebSocket to /bridge");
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

  private bindSocketServer(wss: WebSocketServer): void {
    wss.on("connection", (socket) => {
      this.clients.set(socket, { deviceId: "", paired: false });
      this.handlers.onLog?.("Phone socket connected — waiting for hello");

      socket.on("message", (data) => {
        const raw = typeof data === "string" ? data : data.toString("utf8");
        const message = decodeMessage(raw);
        if (!message) return;
        this.handleMessage(socket, message);
      });

      socket.on("close", () => {
        this.clients.delete(socket);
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
        this.httpsServer.close((err) => (err ? reject(err) : resolve()));
      }),
      new Promise<void>((resolve, reject) => {
        if (!this.cleartextServer) return resolve();
        this.cleartextServer.close((err) => (err ? reject(err) : resolve()));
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

  private handleMessage(socket: WebSocket, message: ProtocolMessage): void {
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

      if (message.code.trim().toUpperCase() !== this.code) {
        this.send(socket, {
          type: "hello_ack",
          ok: false,
          reason: "Invalid pairing code",
        });
        this.handlers.onLog?.("Pairing rejected — bad code");
        socket.close();
        return;
      }

      state.paired = true;
      state.deviceId = message.deviceId;
      this.send(socket, {
        type: "hello_ack",
        ok: true,
        profileId: this.profileId,
        profiles: PROFILES.map(({ id, name, category }) => ({ id, name, category })),
      });
      this.handlers.onLog?.(`Paired device ${message.deviceId.slice(0, 8)}…`);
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

    if (message.type === "motion") {
      this.handlers.onMotion(message);
      return;
    }

    if (message.type === "pad_state") {
      this.handlers.onPadState?.(message);
      return;
    }

    if (message.type === "calibrate") {
      this.handlers.onLog?.("Phone calibrated");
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
