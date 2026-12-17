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

export class PhoneBridge {
  private socket: WebSocket | null = null;
  private handlers: BridgeHandlers;
  private lastError = "";

  constructor(handlers: BridgeHandlers = {}) {
    this.handlers = handlers;
  }

  get error(): string {
    return this.lastError;
  }

  connect(wsBase: string, code: string): void {
    this.disconnect();
    this.handlers.onState?.("connecting");

    const url = normalizeWsUrl(wsBase);
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.addEventListener("open", () => {
      this.send({
        type: "hello",
        protocolVersion: PROTOCOL_VERSION,
        code: code.trim().toUpperCase(),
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
          this.handlers.onState?.("error", this.lastError);
          socket.close();
        }
      }

      this.handlers.onMessage?.(message);
    });

    socket.addEventListener("close", () => {
      if (this.socket === socket) {
        this.socket = null;
        this.handlers.onState?.("idle");
      }
    });

    socket.addEventListener("error", () => {
      this.lastError = "Could not reach GestureDock desktop on this network";
      this.handlers.onState?.("error", this.lastError);
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  send(message: ProtocolMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(encodeMessage(message));
  }
}

function withBridgePath(url: string): string {
  if (url.includes(BRIDGE_WS_PATH)) return url;
  return url.replace(/\/?$/, BRIDGE_WS_PATH);
}

function defaultWsUrl(): string {
  const hostname = window.location.hostname || "127.0.0.1";
  // Native Capacitor apps use cleartext WS (no self-signed cert fight).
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
