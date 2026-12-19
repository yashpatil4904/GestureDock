import {
  BRIDGE_WS_PATH,
  CLEARTEXT_BRIDGE_PORT,
  DEFAULT_BRIDGE_PORT,
} from "@gesturedock/protocol";
import type { SlotPreference } from "./bridge";
import { isNativeApp } from "./native";

export interface PairingFromQr {
  code: string;
  ws: string;
  slot: SlotPreference | null;
  /**
   * Full desktop phone-UI URL from the QR (https://LAN:47831/?code=…).
   * Web on Amplify may open this; the native APK should use cleartext WS instead.
   */
  openUrl: string | null;
}

export function isRemoteHostedUi(): boolean {
  const h = window.location.hostname || "";
  return (
    h.endsWith("amplifyapp.com") ||
    h.endsWith("amazonaws.com") ||
    h.endsWith("cloudfront.net") ||
    Boolean(import.meta.env.VITE_FORCE_REMOTE_UI)
  );
}

/** Native APK must use cleartext LAN WS — Android WebView rejects self-signed wss://. */
export function lanCleartextWs(hostname: string): string {
  return `ws://${hostname}:${CLEARTEXT_BRIDGE_PORT}${BRIDGE_WS_PATH}`;
}

/**
 * Parse a desktop pairing QR payload.
 * Typical: https://192.168.1.10:47831/?code=ABCD
 */
export function parsePairingQr(raw: string): PairingFromQr | null {
  const text = raw.trim();
  if (!text) return null;

  if (/^[A-Za-z0-9]{4,8}$/.test(text)) {
    return { code: text.toUpperCase(), ws: "", slot: null, openUrl: null };
  }

  try {
    const withScheme = /^[a-z]+:\/\//i.test(text) ? text : `https://${text}`;
    const url = new URL(withScheme);
    const code = (url.searchParams.get("code") ?? "").trim().toUpperCase();
    const slotRaw = (url.searchParams.get("slot") ?? "").toLowerCase();
    const slot: SlotPreference | null =
      slotRaw === "1" ? 1 : slotRaw === "2" ? 2 : slotRaw === "auto" ? "auto" : null;

    const wsParam = url.searchParams.get("ws")?.trim() ?? "";
    let ws = wsParam;
    let openUrl: string | null = null;

    const host = url.hostname;
    const port = url.port;
    const isLocalBridge =
      port === String(DEFAULT_BRIDGE_PORT) ||
      port === String(CLEARTEXT_BRIDGE_PORT) ||
      url.pathname.includes(BRIDGE_WS_PATH);

    if (url.protocol === "https:" || url.protocol === "http:") {
      if (isLocalBridge || port === String(DEFAULT_BRIDGE_PORT)) {
        const u = new URL(url.toString());
        if (code) u.searchParams.set("code", code);
        if (slot === 1 || slot === 2) u.searchParams.set("slot", String(slot));
        openUrl = u.toString();
      }
    }

    if (!ws) {
      if (url.protocol.startsWith("ws")) {
        ws = `${url.protocol}//${url.host}${
          url.pathname.includes(BRIDGE_WS_PATH) ? url.pathname : BRIDGE_WS_PATH
        }`;
      } else if (isLocalBridge || port) {
        // Native / cleartext HTTP → ws://LAN:47832 (avoids self-signed wss failures).
        const preferClear =
          isNativeApp() ||
          port === String(CLEARTEXT_BRIDGE_PORT) ||
          url.protocol === "http:";
        if (preferClear) {
          ws = lanCleartextWs(host);
        } else {
          const p = port || String(DEFAULT_BRIDGE_PORT);
          ws = `wss://${host}:${p}${BRIDGE_WS_PATH}`;
        }
      }
    } else if (isNativeApp()) {
      ws = rewriteNativeWs(ws);
    }

    if (!code && !ws && !openUrl) return null;
    return { code, ws, slot, openUrl };
  } catch {
    return null;
  }
}

/** Force Capacitor builds onto cleartext LAN bridge when given a desktop wss URL. */
export function rewriteNativeWs(input: string): string {
  if (!isNativeApp()) return input;
  const trimmed = input.trim();
  if (!trimmed) return trimmed;
  try {
    if (trimmed.startsWith("ws://") || trimmed.startsWith("wss://")) {
      const u = new URL(trimmed);
      if (
        u.protocol === "wss:" &&
        (u.port === String(DEFAULT_BRIDGE_PORT) || u.port === "" || !u.port)
      ) {
        return lanCleartextWs(u.hostname);
      }
      if (u.protocol === "wss:" && u.port === String(CLEARTEXT_BRIDGE_PORT)) {
        return lanCleartextWs(u.hostname);
      }
      return trimmed.includes(BRIDGE_WS_PATH)
        ? trimmed
        : `${trimmed.replace(/\/$/, "")}${BRIDGE_WS_PATH}`;
    }
    if (trimmed.startsWith("https://")) {
      const u = new URL(trimmed);
      return lanCleartextWs(u.hostname);
    }
    if (trimmed.startsWith("http://")) {
      const u = new URL(trimmed);
      return lanCleartextWs(u.hostname);
    }
    // Bare host or host:port
    const host = trimmed.split("/")[0]?.split(":")[0] ?? trimmed;
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return lanCleartextWs(host);
    }
  } catch {
    //
  }
  return trimmed;
}
