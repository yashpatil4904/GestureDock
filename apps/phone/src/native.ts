import { Capacitor } from "@capacitor/core";
import { KeepAwake } from "@capawesome/capacitor-keep-awake";
import { StatusBar, Style } from "@capacitor/status-bar";

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export async function prepareNativeShell(): Promise<void> {
  if (!isNativeApp()) return;

  try {
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // web or unsupported
  }
}

export async function setKeepAwake(enabled: boolean): Promise<void> {
  if (!isNativeApp()) return;
  try {
    if (enabled) await KeepAwake.keepAwake();
    else await KeepAwake.allowSleep();
  } catch {
    // ignore
  }
}
