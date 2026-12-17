import {
  clamp,
  DEFAULT_PAD_BUTTONS,
  type PadButtons,
} from "@gesturedock/protocol";
import { VigemNativePad } from "./vigemNative";

export interface PadAxes {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  leftTrigger: number;
  rightTrigger: number;
}

export interface VirtualPadStatus {
  driverOk: boolean;
  connected: boolean;
  armed: boolean;
  error: string | null;
  axes: PadAxes;
  buttons: PadButtons;
}

const ZERO: PadAxes = {
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
  leftTrigger: 0,
  rightTrigger: 0,
};

/**
 * Virtual Xbox 360 controller via ViGEmBus.
 * Uses koffi + ViGEmClient.dll so Electron does not need a rebuilt .node addon.
 */
export class VirtualPad {
  private backend = new VigemNativePad();
  private driverOk = false;
  private connected = false;
  private armed = false;
  private error: string | null = null;
  private axes: PadAxes = { ...ZERO };
  private buttons: PadButtons = { ...DEFAULT_PAD_BUTTONS };
  private sensitivity = 1;

  getStatus(): VirtualPadStatus {
    return {
      driverOk: this.driverOk,
      connected: this.connected,
      armed: this.armed,
      error: this.error,
      axes: { ...this.axes },
      buttons: { ...this.buttons },
    };
  }

  setSensitivity(value: number): void {
    this.sensitivity = clamp(value, 0.2, 2.5);
  }

  getSensitivity(): number {
    return this.sensitivity;
  }

  setArmed(armed: boolean): VirtualPadStatus {
    this.armed = armed;
    if (!armed) {
      this.resetAll();
    }
    return this.getStatus();
  }

  /** Connect to ViGEmBus and plug in a virtual Xbox 360 pad. */
  init(): VirtualPadStatus {
    const status = this.backend.init();
    this.driverOk = status.driverOk;
    this.connected = status.connected;
    this.error = status.error;
    if (this.connected) {
      this.error = null;
    }
    return this.getStatus();
  }

  applyMapped(mapped: Record<string, number>): PadAxes {
    return this.applyPad(
      {
        leftX: (mapped["pad.leftX"] ?? 0) * this.sensitivity,
        leftY: (mapped["pad.leftY"] ?? 0) * this.sensitivity,
        rightX: (mapped["pad.rightX"] ?? 0) * this.sensitivity,
        rightY: (mapped["pad.rightY"] ?? 0) * this.sensitivity,
        leftTrigger: (mapped["pad.leftTrigger"] ?? 0) * this.sensitivity,
        rightTrigger: (mapped["pad.rightTrigger"] ?? 0) * this.sensitivity,
      },
      this.buttons,
    );
  }

  applyPad(axes: PadAxes, buttons?: Partial<PadButtons>): PadAxes {
    const next: PadAxes = {
      leftX: clamp(axes.leftX, -1, 1),
      leftY: clamp(axes.leftY, -1, 1),
      rightX: clamp(axes.rightX, -1, 1),
      rightY: clamp(axes.rightY, -1, 1),
      leftTrigger: clamp(axes.leftTrigger, 0, 1),
      rightTrigger: clamp(axes.rightTrigger, 0, 1),
    };
    this.axes = next;
    if (buttons) {
      this.buttons = { ...DEFAULT_PAD_BUTTONS, ...buttons };
    }

    if (this.armed && this.connected) {
      this.backend.write(next, this.buttons);
    }

    return { ...this.axes };
  }

  /** @deprecated Prefer applyPad */
  applyAxes(axes: PadAxes): PadAxes {
    return this.applyPad(axes, this.buttons);
  }

  resetAxes(): void {
    this.resetAll();
  }

  resetAll(): void {
    this.axes = { ...ZERO };
    this.buttons = { ...DEFAULT_PAD_BUTTONS };
    if (this.connected) {
      this.backend.write(ZERO, DEFAULT_PAD_BUTTONS);
    }
  }

  dispose(): void {
    try {
      this.resetAll();
    } catch {
      // ignore
    }
    this.backend.dispose();
    this.connected = false;
    this.armed = false;
  }
}
