import {
  BRIDGE_WS_PATH,
  CLEARTEXT_BRIDGE_PORT,
  DEFAULT_BRIDGE_PORT,
  PROTOCOL_VERSION,
  decodeMessage,
  encodeMessage,
  type PlayerSlot,
  type ProtocolMessage,
} from "@gesturedock/protocol";
import { CLOUD_WS_URL } from "./cloudConfig";
import { getDeviceId } from "./deviceId";
import { isNativeApp } from "./native";
import { isRemoteHostedUi, lanCleartextWs, rewriteNativeWs } from "./pairingQr";

export type BridgeState = "idle" | "connecting" | "linked" | "error";
export type SlotPreference = PlayerSlot | "auto";
export type TransportMode = "local" | "cloud";

export interface BridgeHandlers {
  onState?: (state: BridgeState, detail?: string) => void;
  onMessage?: (message: ProtocolMessage) => void;
  onSlot?: (slot: PlayerSlot | null, occupancy?: { 1: boolean; 2: boolean }) => void;
}

const RECONNECT_BASE_MS = 800;
const RECONNECT_MAX_MS = 8000;
const MAX_RECONNECT_ATTEMPTS = 8;
const CONNECT_TIMEOUT_MS = 8000;

/** Pages that can open the desktop bridge directly. Everyone else joins by room code. */
export function canUseLocalBridgeFromPage(): boolean {
  if (isNativeApp()) return true;
  if (isRemoteHostedUi()) return false;
  const { protocol, port } = window.location;
  if (protocol === "https:" && port === String(DEFAULT_BRIDGE_PORT)) return true;
  if (protocol === "http:" && !window.isSecureContext) return true;
  return false;
}

export class PhoneBridge {
  private socket: WebSocket | null = null;
  private handlers: BridgeHandlers;
  private lastError = "";
  private lastWsBase = "";
  private lastCode = "";
  private slotPreference: SlotPreference = "auto";
  private assignedSlot: PlayerSlot | null = null;
  private transport: TransportMode = "local";
  private autoReconnect = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private intentionalClose = false;
  private connectTimer: number | null = null;
  private triedCloudFallback = false;
  private helloOk = false;
  private pairingRejected = false;

  constructor(handlers: BridgeHandlers = {}) {
    this.handlers = handlers;
  }

  get error(): string {
    return this.lastError;
  }

  get isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  get playerSlot(): PlayerSlot | null {
    return this.assignedSlot;
  }

  get transportMode(): TransportMode {
    return this.transport;
  }

  setAutoReconnect(enabled: boolean): void {
    this.autoReconnect = enabled;
    if (!enabled) this.clearReconnectTimer();
  }

  setSlotPreference(pref: SlotPreference): void {
    this.slotPreference = pref;
  }

  /**
   * Local bridge: pass desktop WS base (or empty when same-origin).
   * Cloud (Amplify): room code is enough — uses CLOUD_WS_URL.
   */
  connect(wsBase: string, code: string, slot?: SlotPreference, forceMode?: TransportMode): void {
    this.lastWsBase = wsBase;
    this.lastCode = code.trim().toUpperCase();
    if (slot) this.slotPreference = slot;
    this.transport =
      forceMode ??
      (isRemoteHostedUi() && !wsBase.trim() ? "cloud" : wsBase.trim().startsWith("cloud:") ? "cloud" : "local");
    if (this.lastWsBase.startsWith("cloud:")) {
      this.transport = "cloud";
      this.lastWsBase = "";
    }
    // Room code with no reachable LAN bridge → cloud room (desktop cloud host).
    if (!wsBase.trim() && forceMode !== "local" && !canUseLocalBridgeFromPage()) {
      this.transport = "cloud";
    }
    if (forceMode === "local") this.transport = "local";
    if (forceMode === "cloud") this.transport = "cloud";

    this.intentionalClose = false;
    this.reconnectAttempt = 0;
    this.triedCloudFallback = this.transport === "cloud";
    this.helloOk = false;
    this.pairingRejected = false;
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.openSocket();
  }

  /** Amplify / WAN: join cloud room by pairing code. */
  connectCloud(code: string, slot?: SlotPreference): void {
    this.connect("", code, slot, "cloud");
  }

  disconnect(): void {
    this.autoReconnect = false;
    this.intentionalClose = true;
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.reconnectAttempt = 0;
    this.helloOk = false;
    this.assignedSlot = null;
    this.handlers.onSlot?.(null);
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.handlers.onState?.("idle");
  }

  claimSlot(playerSlot: PlayerSlot): void {
    this.slotPreference = playerSlot;
    if (this.transport === "cloud") {
      // Re-join room with new slot (Lambda has no claim_slot route).
      if (this.lastCode) this.connectCloud(this.lastCode, playerSlot);
      return;
    }
    this.send({ type: "claim_slot", playerSlot });
  }

  send(message: ProtocolMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    if (this.transport === "cloud") {
      this.socket.send(
        JSON.stringify({
          action: "relay",
          room: this.lastCode,
          message,
        }),
      );
      return;
    }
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

    const url =
      this.transport === "cloud" ? CLOUD_WS_URL : normalizeWsUrl(this.lastWsBase);

    if (!url) {
      this.lastError = remoteUiHint();
      this.autoReconnect = false;
      this.handlers.onState?.("error", this.lastError);
      return;
    }

    if (
      this.transport === "local" &&
      window.isSecureContext &&
      url.startsWith("ws://") &&
      !isNativeApp()
    ) {
      if (this.lastCode && !this.triedCloudFallback) {
        this.fallbackToCloud("This page can’t use the local bridge");
        return;
      }
      this.lastError =
        "This page can’t reach the PC directly. Enter the room code to join through the cloud.";
      this.autoReconnect = false;
      this.handlers.onState?.("error", this.lastError);
      return;
    }

    this.handlers.onState?.(
      "connecting",
      this.transport === "cloud"
        ? `Cloud room ${this.lastCode}…`
        : `Connecting to ${url.replace(/\?.*$/, "")}…`,
    );

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch (e) {
      this.lastError = e instanceof Error ? e.message : "Invalid WebSocket URL";
      this.autoReconnect = false;
      this.handlers.onState?.("error", this.lastError);
      return;
    }
    this.socket = socket;
    this.helloOk = false;
    this.armConnectTimeout(socket);

    socket.addEventListener("open", () => {
      this.clearConnectTimer();
      if (this.transport === "cloud") {
        socket.send(
          JSON.stringify({
            action: "join",
            room: this.lastCode,
            role: "controller",
            playerSlot: this.slotPreference === "auto" ? undefined : this.slotPreference,
            deviceId: getDeviceId(),
          }),
        );
        return;
      }
      this.send({
        type: "hello",
        protocolVersion: PROTOCOL_VERSION,
        code: this.lastCode,
        deviceId: getDeviceId(),
        playerSlot: this.slotPreference,
      });
    });

    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;

      if (this.transport === "cloud") {
        this.handleCloudMessage(event.data, socket);
        return;
      }

      const message = decodeMessage(event.data);
      if (!message) return;
      this.handleProtocolMessage(message, socket);
    });

    socket.addEventListener("close", () => {
      // A replaced socket closes after the new one is already current.
      // Ignoring that late close keeps the fresh connection from being torn down.
      if (this.socket !== socket) return;
      this.socket = null;
      this.clearConnectTimer();
      if (this.intentionalClose) return;

      if (this.pairingRejected) {
        this.handlers.onState?.("error", this.lastError || "Pairing rejected");
        return;
      }

      if (
        !this.helloOk &&
        this.transport === "local" &&
        this.lastCode &&
        !this.triedCloudFallback
      ) {
        this.fallbackToCloud("LAN bridge did not answer");
        return;
      }

      if (!this.autoReconnect || this.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
        this.autoReconnect = false;
        if (!this.lastError) {
          this.lastError =
            this.transport === "cloud"
              ? "Cloud room unreachable — is the desktop online and joined to this code?"
              : unreachableHint(url);
        }
        this.handlers.onState?.("error", this.lastError);
        return;
      }

      const retryLabel = this.lastError
        ? `${this.lastError} Retry ${this.reconnectAttempt + 1}/${MAX_RECONNECT_ATTEMPTS}…`
        : `Connection lost — retry ${this.reconnectAttempt + 1}/${MAX_RECONNECT_ATTEMPTS}…`;
      this.handlers.onState?.("connecting", retryLabel);
      this.scheduleReconnect();
    });

    socket.addEventListener("error", () => {
      if (this.socket !== socket) return;
      if (!this.lastError) {
        this.lastError =
          this.transport === "cloud"
            ? "Cloud WebSocket error"
            : unreachableHint(url);
      }
    });
  }

  private handleCloudMessage(raw: string, socket: WebSocket): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === "host_left") {
      this.helloOk = false;
      this.lastError =
        typeof msg.reason === "string" ? msg.reason : "Desktop left the room — reconnect";
      this.handlers.onState?.("connecting", this.lastError);
      socket.close();
      return;
    }

    if (msg.type === "hello_ack") {
      if (msg.ok) {
        this.helloOk = true;
        this.reconnectAttempt = 0;
        if (msg.playerSlot === 1 || msg.playerSlot === 2) {
          this.assignedSlot = msg.playerSlot;
          this.handlers.onSlot?.(
            msg.playerSlot,
            msg.slots as { 1: boolean; 2: boolean } | undefined,
          );
        }
        this.handlers.onState?.("linked");
      } else {
        this.lastError = typeof msg.reason === "string" ? msg.reason : "Cloud join rejected";
        if (msg.retry === true && this.autoReconnect) {
          this.handlers.onState?.("connecting", this.lastError);
          socket.close();
          return;
        }
        this.pairingRejected = true;
        this.autoReconnect = false;
        this.handlers.onState?.("error", this.lastError);
        this.handlers.onSlot?.(
          this.assignedSlot,
          msg.slots as { 1: boolean; 2: boolean } | undefined,
        );
        socket.close();
      }
      return;
    }

    if (msg.type === "status" && msg.slots) {
      this.handlers.onSlot?.(this.assignedSlot, msg.slots as { 1: boolean; 2: boolean });
    }

    // Relayed protocol from host/peers (rare for controller)
    if (typeof msg.type === "string") {
      const decoded = msg as unknown as ProtocolMessage;
      this.handlers.onMessage?.(decoded);
    }
  }

  private handleProtocolMessage(message: ProtocolMessage, socket: WebSocket): void {
    if (message.type === "hello_ack") {
      if (message.ok) {
        this.helloOk = true;
        this.reconnectAttempt = 0;
        if (message.playerSlot === 1 || message.playerSlot === 2) {
          this.assignedSlot = message.playerSlot;
          this.handlers.onSlot?.(message.playerSlot, message.slots);
        }
        this.handlers.onState?.("linked");
      } else {
        this.pairingRejected = true;
        this.lastError = message.reason ?? "Pairing rejected";
        this.autoReconnect = false;
        this.handlers.onState?.("error", this.lastError);
        this.handlers.onSlot?.(this.assignedSlot, message.slots);
        socket.close();
      }
    }

    if (message.type === "status" && message.slots) {
      this.handlers.onSlot?.(this.assignedSlot, message.slots);
    }

    this.handlers.onMessage?.(message);
  }

  private fallbackToCloud(reason: string): void {
    this.triedCloudFallback = true;
    this.transport = "cloud";
    this.lastWsBase = "";
    this.reconnectAttempt = 0;
    this.handlers.onState?.("connecting", `${reason} — joining cloud room ${this.lastCode}…`);
    this.openSocket();
  }

  private armConnectTimeout(socket: WebSocket): void {
    this.clearConnectTimer();
    this.connectTimer = window.setTimeout(() => {
      this.connectTimer = null;
      if (this.socket !== socket || socket.readyState === WebSocket.OPEN) return;
      try {
        socket.close();
      } catch {
        // close handler performs fallback or retry
      }
    }, CONNECT_TIMEOUT_MS);
  }

  private clearConnectTimer(): void {
    if (this.connectTimer != null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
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

function remoteUiHint(): string {
  return "Enter the room code from the desktop (cloud), or open the LAN QR on the same Wi‑Fi.";
}

function unreachableHint(url: string): string {
  if (url.startsWith("wss://")) {
    return "WSS failed (self-signed?). On the APK: Scan QR again, or enter the PC LAN IP for ws://:47832, or Connect with only the room code (cloud).";
  }
  if (isNativeApp()) {
    return "Can’t reach desktop. Same Wi‑Fi? Enter PC LAN IP from the desktop panel, or Connect with only the room code (cloud).";
  }
  return "Could not reach GestureDock desktop. Same Wi‑Fi? Desktop running?";
}

function withBridgePath(url: string): string {
  if (url.includes(BRIDGE_WS_PATH)) return url;
  return url.replace(/\/?$/, BRIDGE_WS_PATH);
}

function defaultWsUrl(): string | null {
  // Capacitor / Amplify hosts are not the PC — never invent ws://localhost.
  if (isRemoteHostedUi() || isNativeApp()) return null;
  const hostname = window.location.hostname || "127.0.0.1";
  const host = window.location.host || `127.0.0.1:${DEFAULT_BRIDGE_PORT}`;
  if (window.location.protocol === "https:") {
    if (window.location.port === String(DEFAULT_BRIDGE_PORT) || !window.location.port) {
      return withBridgePath(`wss://${host}`);
    }
    return withBridgePath(`wss://${hostname}:${DEFAULT_BRIDGE_PORT}`);
  }
  return withBridgePath(`ws://${hostname}:${CLEARTEXT_BRIDGE_PORT}`);
}

function normalizeWsUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return defaultWsUrl();

  if (isNativeApp()) {
    const rewritten = rewriteNativeWs(trimmed);
    if (rewritten.startsWith("ws://") || rewritten.startsWith("wss://")) {
      return withBridgePath(rewritten);
    }
    // Bare LAN IP
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(trimmed)) {
      return lanCleartextWs(trimmed);
    }
    const hostOnly = trimmed.split(":")[0] ?? trimmed;
    if (hostOnly && hostOnly !== "localhost" && hostOnly !== "127.0.0.1") {
      return lanCleartextWs(hostOnly);
    }
    return null;
  }

  if (trimmed.startsWith("ws://") || trimmed.startsWith("wss://")) return withBridgePath(trimmed);
  if (trimmed.startsWith("http://")) {
    return withBridgePath(`ws://${trimmed.slice("http://".length)}`);
  }
  if (trimmed.startsWith("https://")) {
    return withBridgePath(`wss://${trimmed.slice("https://".length)}`);
  }
  if (trimmed.includes(":")) return withBridgePath(`ws://${trimmed}`);
  if (isRemoteHostedUi() || window.location.protocol === "https:") {
    return withBridgePath(`wss://${trimmed}:${DEFAULT_BRIDGE_PORT}`);
  }
  return withBridgePath(`ws://${trimmed}:${CLEARTEXT_BRIDGE_PORT}`);
}

export function readQueryParams(): { code: string; ws: string; slot: SlotPreference } {
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get("slot") ?? "auto").toLowerCase();
  const slot: SlotPreference = raw === "1" ? 1 : raw === "2" ? 2 : "auto";
  return {
    code: (params.get("code") ?? "").toUpperCase(),
    ws: params.get("ws") ?? "",
    slot,
  };
}
