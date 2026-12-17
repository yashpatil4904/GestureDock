import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { BackgroundMode } from "@anuradev/capacitor-background-mode";

let active = false;
let appStateBound = false;

function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

function isAndroid(): boolean {
  return Capacitor.getPlatform() === "android";
}

/**
 * Keep JS + WebSocket alive with the screen OFF.
 * Uses an Android foreground service (PARTIAL_WAKE_LOCK) — not a screen wake lock.
 */
async function enableNativeBackground(): Promise<void> {
  if (!isNative() || !isAndroid()) return;

  try {
    const { notifications } = await BackgroundMode.requestNotificationsPermission();
    if (notifications !== "granted") {
      console.warn("[GestureDock] Notification permission required to survive screen-off");
    }

    try {
      const batt = await BackgroundMode.checkBatteryOptimizations();
      if (batt?.enabled) {
        await BackgroundMode.requestDisableBatteryOptimizations();
      }
    } catch {
      // optional
    }

    // Start FGS immediately so PARTIAL_WAKE_LOCK is held before the screen turns off.
    await BackgroundMode.enable({
      title: "GestureDock",
      text: "Controller active — tap Disconnect in app to stop",
      autoStartOnBackground: false,
      allowMicrophoneInBackground: false,
      disableWebViewOptimization: true,
      silent: true,
      hidden: false,
    });
    await BackgroundMode.disableWebViewOptimizations();
  } catch (err) {
    console.warn("[GestureDock] background mode enable failed", err);
    try {
      await BackgroundMode.disableWebViewOptimizations();
    } catch {
      // ignore
    }
  }
}

async function disableNativeBackground(): Promise<void> {
  if (!isNative() || !isAndroid()) return;
  try {
    await BackgroundMode.disable();
  } catch {
    // ignore
  }
}

function bindLifecycle(): void {
  if (appStateBound || !isNative()) return;
  appStateBound = true;

  void App.addListener("appStateChange", ({ isActive }) => {
    if (!active) return;
    // Re-assert WebView visibility / FGS after screen unlock or resume
    if (isActive && isAndroid()) {
      void BackgroundMode.disableWebViewOptimizations().catch(() => undefined);
    }
  });
}

/**
 * Keep sensors + bridge JS running while the user wants a session.
 * Survives screen-off on Android via foreground service.
 * Cleared only by explicit Disconnect (setSessionKeepAlive(false)).
 */
export async function setSessionKeepAlive(enabled: boolean): Promise<void> {
  if (enabled === active) return;
  active = enabled;
  bindLifecycle();

  if (enabled) {
    await enableNativeBackground();
  } else {
    await disableNativeBackground();
  }
}

export function isSessionKeepAliveActive(): boolean {
  return active;
}
