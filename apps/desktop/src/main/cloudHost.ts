import WebSocket from "ws";
import type {
  MotionMessage,
  ObjectOrientMessage,
  PadStateMessage,
  PlayerSlot,
  ProtocolMessage,
} from "@gesturedock/protocol";
import { DEFAULT_CLOUD_WS } from "./cloudConfig";

export interface CloudHostStatus {
  enabled: boolean;
  connected: boolean;
  room: string | null;
  url: string;
  error: string | null;
}

export interface CloudHostHandlers {
  onPadState: (pad: PadStateMessage, slot: PlayerSlot) => void;
  onMotion: (motion: MotionMessage) => void;
  onObjectOrient?: (orient: ObjectOrientMessage) => void;
  onPeerLeft?: (slot: PlayerSlot) => void;
  onProfileSelect?: (profileId: string) => void;
  onStatus?: (status: CloudHostStatus) => void;
  onLog?: (line: string) => void;
}

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 12000;
const JOIN_ACK_MS = 8000;
const KEEPALIVE_MS = 4 * 60 * 1000;

/**
 * Desktop joins the AWS room as `host` and feeds local ViGEm from relayed pad frames.
 * LAN BridgeServer stays separate — this is only for Amplify / WAN phones.
 */
export class CloudHost {
  private socket: WebSocket | null = null;
  private room: string | null = null;
  private enabled = false;
  private connected = false;
  private connecting = false;
  private error: string | null = null;
  private url = DEFAULT_CLOUD_WS;
  private handlers: CloudHostHandlers;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private intentionalClose = false;
  private lastPadT: Record<PlayerSlot, number> = { 1: 0, 2: 0 };
  private joinTimer: ReturnType<typeof setTimeout> | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  constructor(handlers: CloudHostHandlers, url = DEFAULT_CLOUD_WS) {
    this.handlers = handlers;
    this.url = url;
  }

  getStatus(): CloudHostStatus {
    return {
      enabled: this.enabled,
      connected: this.connected,
      room: this.room,
      url: this.url,
      error: this.error,
    };
  }

  /** Join (or re-join) the cloud room using the desktop pairing code. */
  setRoom(code: string): void {
    const next = code.trim().toUpperCase();
    if (!next || next === "----") return;
    this.enabled = true;
    if (this.room === next && (this.connected || this.connecting)) {
      this.emitStatus();
      return;
    }
    if (this.room && this.room !== next && this.connected) {
      this.sendRaw({
        action: "relay",
        room: this.room,
        message: {
          type: "hello_ack",
          ok: false,
          reason: "Pairing code rotated — reconnect",
        },
      });
    }
    this.room = next;
    this.reconnectAttempt = 0;
    this.lastPadT = { 1: 0, 2: 0 };
    this.open();
  }

  stop(): void {
    this.enabled = false;
    this.intentionalClose = true;
    this.clearReconnect();
    this.clearJoinTimer();
    this.clearKeepalive();
    this.room = null;
    this.connected = false;
    this.connecting = false;
    try {
      this.socket?.close();
    } catch {
      //
    }
    this.socket = null;
    this.emitStatus();
  }

  private open(): void {
    this.clearReconnect();
    this.intentionalClose = false;
    if (!this.room) return;

    const previous = this.socket;
    this.socket = null;
    this.connecting = true;
    this.connected = false;
    if (previous) {
      previous.removeAllListeners();
      try {
        previous.close();
      } catch {
        //
      }
    }

    this.handlers.onLog?.(`Cloud room: connecting (${this.room})…`);
    const socket = new WebSocket(this.url);
    this.socket = socket;

    socket.on("open", () => {
      if (this.socket !== socket) return;
      this.error = null;
      this.sendRaw({
        action: "join",
        room: this.room,
        role: "host",
        deviceId: `desktop-host`,
      });
      this.armJoinTimer(socket);
    });

    socket.on("message", (data) => {
      const raw = typeof data === "string" ? data : data.toString("utf8");
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleMessage(msg);
    });

    socket.on("close", () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.connected = false;
      this.connecting = false;
      this.clearJoinTimer();
      this.clearKeepalive();
      this.emitStatus();
      if (this.intentionalClose || !this.enabled) return;
      this.scheduleReconnect();
    });

    socket.on("error", (err) => {
      if (this.socket !== socket) return;
      const message = err instanceof Error ? err.message : String(err);
      if (/closed before the connection was established/i.test(message)) return;
      this.error = message;
      this.handlers.onLog?.(`Cloud room error: ${this.error}`);
    });
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = msg.type;

    if (type === "hello_ack") {
      if (msg.ok) {
        this.connected = true;
        this.connecting = false;
        this.reconnectAttempt = 0;
        this.error = null;
        this.clearJoinTimer();
        this.startKeepalive();
        this.handlers.onLog?.(
          `Cloud room linked — Amplify phones can join with code ${this.room}`,
        );
        this.emitStatus();
      } else {
        this.connected = false;
        this.connecting = false;
        this.error = typeof msg.reason === "string" ? msg.reason : "Cloud join rejected";
        this.handlers.onLog?.(`Cloud join failed: ${this.error}`);
        this.emitStatus();
        try {
          this.socket?.close();
        } catch {
          // close handler reconnects
        }
      }
      return;
    }

    if (type === "peer_left") {
      const slot = msg.playerSlot === 2 ? 2 : msg.playerSlot === 1 ? 1 : null;
      if (slot) this.handlers.onPeerLeft?.(slot);
      return;
    }

    if (type === "status") {
      return;
    }

    // Relayed protocol payloads from phones
    if (type === "pad_state") {
      const pad = msg as unknown as PadStateMessage;
      const slot: PlayerSlot = pad.playerSlot === 2 ? 2 : 1;
      const t = typeof pad.t === "number" ? pad.t : 0;
      const prev = this.lastPadT[slot];
      // Cloud relays can arrive out of order. Keep the newest frame for this phone.
      if (t && prev && t < prev && prev - t < 2000) return;
      if (t) this.lastPadT[slot] = t;
      this.handlers.onPadState(pad, slot);
      return;
    }

    if (type === "motion") {
      this.handlers.onMotion(msg as unknown as MotionMessage);
      return;
    }

    if (type === "object_orient") {
      this.handlers.onObjectOrient?.(msg as unknown as ObjectOrientMessage);
      return;
    }

    if (type === "profile_select" && typeof msg.profileId === "string") {
      this.handlers.onProfileSelect?.(msg.profileId);
      return;
    }

    if (type === "calibrate") {
      // Host uses object_orient/calibrate from phone via relay; ignore bare calibrate.
      return;
    }

    // Ignore unknown
    void type as ProtocolMessage["type"] | undefined;
  }

  private sendRaw(payload: unknown): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(payload));
  }

  private scheduleReconnect(): void {
    this.clearReconnect();
    if (!this.enabled || !this.room) return;
    const delay = Math.min(
      RECONNECT_MAX_MS,
      RECONNECT_BASE_MS * Math.pow(1.5, this.reconnectAttempt),
    );
    this.reconnectAttempt += 1;
    this.handlers.onLog?.(
      `Cloud room reconnect in ${Math.round(delay / 1000)}s (attempt ${this.reconnectAttempt})…`,
    );
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.enabled) this.open();
    }, delay);
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private armJoinTimer(socket: WebSocket): void {
    this.clearJoinTimer();
    this.joinTimer = setTimeout(() => {
      this.joinTimer = null;
      if (this.socket !== socket || this.connected) return;
      this.error = "Cloud room join timed out";
      this.handlers.onLog?.("Cloud room join timed out — reconnecting");
      try {
        socket.close();
      } catch {
        // close handler reconnects
      }
    }, JOIN_ACK_MS);
  }

  private clearJoinTimer(): void {
    if (this.joinTimer) {
      clearTimeout(this.joinTimer);
      this.joinTimer = null;
    }
  }

  private startKeepalive(): void {
    this.clearKeepalive();
    this.keepaliveTimer = setInterval(() => {
      if (!this.connected || !this.room) return;
      this.sendRaw({
        action: "relay",
        room: this.room,
        message: { type: "host_keepalive", t: Date.now() },
      });
    }, KEEPALIVE_MS);
  }

  private clearKeepalive(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private emitStatus(): void {
    this.handlers.onStatus?.(this.getStatus());
  }
}
