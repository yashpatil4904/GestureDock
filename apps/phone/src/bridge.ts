import {
  BRIDGE_WS_PATH,
  CLEARTEXT_BRIDGE_PORT,
  DEFAULT_BRIDGE_PORT,
  PROTOCOL_VERSION,
  decodeMessage,
  encodeMessage,
  type ProtocolMessage,
} from "@gesturedock/protocol";
import { getDeviceId } from "./deviceId";
import { isNativeApp } from "./native";

export type BridgeState = "idle" | "connecting" | "linked" | "error";

export interface BridgeHandlers {
  onState?: (state: BridgeState, detail?: string) => void;
  onMessage?: (message: ProtocolMessage) => void;
}

const RECONNECT_BASE_MS = 800;
const RECONNECT_MAX_MS = 8000;

export class PhoneBridge {
  private socket: WebSocket | null = null;
  private handlers: BridgeHandlers;
  private lastError = "";
  private lastWsBase = "";
  private lastCode = "";
  /** When true, unexpected closes schedule reconnect. Cleared by disconnect(). */
  private autoReconnect = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private intentionalClose = false;

  constructor(handlers: BridgeHandlers = {}) {
    this.handlers = handlers;
  }

  get error(): string {
    return this.lastError;
  }

  get isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  /** Enable/disable auto-reconnect after drops (screen sleep, Wi‑Fi blip). */
  setAutoReconnect(enabled: boolean): void {
    this.autoReconnect = enabled;
    if (!enabled) this.clearReconnectTimer();
  }

  connect(wsBase: string, code: string): void {
    this.lastWsBase = wsBase;
    this.lastCode = code.trim().toUpperCase();
    this.intentionalClose = false;
    this.clearReconnectTimer();
    this.openSocket();
  }

  disconnect(): void {
    this.autoReconnect = false;
    this.intentionalClose = true;
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.handlers.onState?.("idle");
  }

  send(message: ProtocolMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(encodeMessage(message));
  }

  private openSocket(): void {
    if (this.socket) {
      this.intentionalClose = true;
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
      this.intentionalClose = false;
    }

    this.handlers.onState?.("connecting");
    const url = normalizeWsUrl(this.lastWsBase);
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.addEventListener("open", () => {
      this.reconnectAttempt = 0;
      this.send({
        type: "hello",
        protocolVersion: PROTOCOL_VERSION,
        code: this.lastCode,
        deviceId: getDeviceId(),
      });
    });

    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      const message = decodeMessage(event.data);
      if (!message) return;

      if (message.type === "hello_ack") {
        if (message.ok) {
          this.handlers.onState?.("linked");
        } else {
          this.lastError = message.reason ?? "Pairing rejected";
          this.autoReconnect = false;
          this.handlers.onState?.("error", this.lastError);
          socket.close();
        }
      }

      this.handlers.onMessage?.(message);
    });

    socket.addEventListener("close", () => {
      if (this.socket === socket) this.socket = null;
      if (this.intentionalClose) return;

      this.handlers.onState?.("idle", "Connection lost — reconnecting…");
      this.scheduleReconnect();
    });

    socket.addEventListener("error", () => {
      this.lastError = "Could not reach GestureDock desktop on this network";
      // close handler schedules reconnect
    });
  }

  private scheduleReconnect(): void {
    if (!this.autoReconnect || !this.lastCode) return;
    this.clearReconnectTimer();
    const delay = Math.min(
      RECONNECT_MAX_MS,
      RECONNECT_BASE_MS * Math.pow(1.6, this.reconnectAttempt),
    );
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.autoReconnect) return;
      this.openSocket();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer != null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}

function withBridgePath(url: string): string {
  if (url.includes(BRIDGE_WS_PATH)) return url;
  return url.replace(/\/?$/, BRIDGE_WS_PATH);
}

function defaultWsUrl(): string {
  const hostname = window.location.hostname || "127.0.0.1";
  if (isNativeApp()) {
    return withBridgePath(`ws://${hostname}:${CLEARTEXT_BRIDGE_PORT}`);
  }
  const host = window.location.host || `127.0.0.1:${DEFAULT_BRIDGE_PORT}`;
  if (window.location.protocol === "https:") {
    if (window.location.port === String(DEFAULT_BRIDGE_PORT) || !window.location.port) {
      return withBridgePath(`wss://${host}`);
    }
    return withBridgePath(`wss://${hostname}:${DEFAULT_BRIDGE_PORT}`);
  }
  return withBridgePath(`ws://${hostname}:${CLEARTEXT_BRIDGE_PORT}`);
}

function normalizeWsUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return defaultWsUrl();
  if (trimmed.startsWith("ws://") || trimmed.startsWith("wss://")) return withBridgePath(trimmed);
  if (trimmed.startsWith("http://")) {
    return withBridgePath(`ws://${trimmed.slice("http://".length)}`);
  }
  if (trimmed.startsWith("https://")) {
    return withBridgePath(`wss://${trimmed.slice("https://".length)}`);
  }
  if (trimmed.includes(":")) return withBridgePath(`ws://${trimmed}`);
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  return withBridgePath(`${scheme}://${trimmed}:${DEFAULT_BRIDGE_PORT}`);
}

export function readQueryParams(): { code: string; ws: string } {
  const params = new URLSearchParams(window.location.search);
  return {
    code: (params.get("code") ?? "").toUpperCase(),
    ws: params.get("ws") ?? "",
  };
}
