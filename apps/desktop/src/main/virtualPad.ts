import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { clamp } from "@gesturedock/protocol";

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
}

const ZERO: PadAxes = {
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
  leftTrigger: 0,
  rightTrigger: 0,
};

type AxisHandle = { setValue: (value: number) => void };
type Controller = {
  connect: () => Error | null;
  disconnect: () => void;
  updateMode: string;
  update: () => void;
  axis: {
    leftX: AxisHandle;
    leftY: AxisHandle;
    rightX: AxisHandle;
    rightY: AxisHandle;
    leftTrigger: AxisHandle;
    rightTrigger: AxisHandle;
  };
};

type ViGEmClientInstance = {
  connect: () => Error | null;
  createX360Controller: () => Controller;
};

type ViGEmClientCtor = new () => ViGEmClientInstance;

const nodeRequire = createRequire(__filename);

/**
 * Only load vigemclient when the compiled native addon exists.
 * Avoids Electron crashing / noisy MODULE_NOT_FOUND when node-gyp wasn't run.
 */
function tryLoadViGEmCtor(): ViGEmClientCtor | null {
  let entry: string;
  try {
    entry = nodeRequire.resolve("vigemclient");
  } catch {
    return null;
  }

  const nativeAddon = join(dirname(entry), "build", "Release", "vigemclient.node");
  if (!existsSync(nativeAddon)) {
    return null;
  }

  try {
    const mod = nodeRequire("vigemclient") as ViGEmClientCtor | { default: ViGEmClientCtor };
    return typeof mod === "function" ? mod : (mod.default ?? null);
  } catch {
    return null;
  }
}

/**
 * Virtual Xbox 360 controller via ViGEmBus (`vigemclient`).
 * Requires ViGEmBus driver + a built native addon (VS C++ Build Tools).
 */
export class VirtualPad {
  private client: ViGEmClientInstance | null = null;
  private controller: Controller | null = null;
  private driverOk = false;
  private connected = false;
  private armed = false;
  private error: string | null = null;
  private axes: PadAxes = { ...ZERO };
  private sensitivity = 1;

  getStatus(): VirtualPadStatus {
    return {
      driverOk: this.driverOk,
      connected: this.connected,
      armed: this.armed,
      error: this.error,
      axes: { ...this.axes },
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
      this.resetAxes();
    }
    return this.getStatus();
  }

  /** Try to talk to ViGEmBus and plug in a virtual pad. */
  init(): VirtualPadStatus {
    if (process.platform !== "win32") {
      this.error = "Virtual gamepad is only supported on Windows in this build";
      this.driverOk = false;
      return this.getStatus();
    }

    const Ctor = tryLoadViGEmCtor();
    if (!Ctor) {
      this.driverOk = false;
      this.connected = false;
      this.error =
        "ViGEm native module not built — using mouse/keys fallback. Optional: install VS C++ Build Tools, then pnpm --filter @gesturedock/desktop exec electron-rebuild -f -w vigemclient";
      return this.getStatus();
    }

    try {
      this.client = new Ctor();
      const connectErr = this.client.connect();
      if (connectErr) {
        this.driverOk = false;
        this.error =
          connectErr.message ||
          "ViGEmBus driver not found. Install ViGEmBus, then restart GestureDock.";
        return this.getStatus();
      }

      this.driverOk = true;
      this.controller = this.client.createX360Controller();
      this.controller.updateMode = "manual";
      const plugErr = this.controller.connect();
      if (plugErr) {
        this.connected = false;
        this.error = plugErr.message || "Failed to create virtual Xbox controller";
        return this.getStatus();
      }

      this.connected = true;
      this.error = null;
      this.resetAxes();
      return this.getStatus();
    } catch (err) {
      this.driverOk = false;
      this.connected = false;
      this.error =
        err instanceof Error
          ? err.message
          : "ViGEm failed to start — using mouse/keys fallback.";
      return this.getStatus();
    }
  }

  applyMapped(mapped: Record<string, number>): PadAxes {
    return this.applyAxes({
      leftX: (mapped["pad.leftX"] ?? 0) * this.sensitivity,
      leftY: (mapped["pad.leftY"] ?? 0) * this.sensitivity,
      rightX: (mapped["pad.rightX"] ?? 0) * this.sensitivity,
      rightY: (mapped["pad.rightY"] ?? 0) * this.sensitivity,
      leftTrigger: (mapped["pad.leftTrigger"] ?? 0) * this.sensitivity,
      rightTrigger: (mapped["pad.rightTrigger"] ?? 0) * this.sensitivity,
    });
  }

  applyAxes(axes: PadAxes): PadAxes {
    const next: PadAxes = {
      leftX: clamp(axes.leftX, -1, 1),
      leftY: clamp(axes.leftY, -1, 1),
      rightX: clamp(axes.rightX, -1, 1),
      rightY: clamp(axes.rightY, -1, 1),
      leftTrigger: clamp(axes.leftTrigger, 0, 1),
      rightTrigger: clamp(axes.rightTrigger, 0, 1),
    };
    this.axes = next;

    if (!this.armed || !this.controller || !this.connected) {
      return { ...this.axes };
    }

    this.writeHardware(next);
    return { ...this.axes };
  }

  resetAxes(): void {
    this.axes = { ...ZERO };
    if (this.controller && this.connected) {
      this.writeHardware(ZERO);
    }
  }

  dispose(): void {
    try {
      this.resetAxes();
      this.controller?.disconnect();
    } catch {
      // ignore
    }
    this.controller = null;
    this.client = null;
    this.connected = false;
    this.armed = false;
  }

  private writeHardware(axes: PadAxes): void {
    if (!this.controller) return;
    this.controller.axis.leftX.setValue(axes.leftX);
    this.controller.axis.leftY.setValue(axes.leftY);
    this.controller.axis.rightX.setValue(axes.rightX);
    this.controller.axis.rightY.setValue(axes.rightY);
    this.controller.axis.leftTrigger.setValue(axes.leftTrigger);
    this.controller.axis.rightTrigger.setValue(axes.rightTrigger);
    this.controller.update();
  }
}
