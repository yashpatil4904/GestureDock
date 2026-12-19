import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import koffi from "koffi";
import { DEFAULT_PAD_BUTTONS, type PadButtons } from "@gesturedock/protocol";

export interface PadAxes {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  leftTrigger: number;
  rightTrigger: number;
}

const VIGEM_ERROR_NONE = 0x20000000;

const XUSB = {
  DPAD_UP: 0x0001,
  DPAD_DOWN: 0x0002,
  DPAD_LEFT: 0x0004,
  DPAD_RIGHT: 0x0008,
  START: 0x0010,
  BACK: 0x0020,
  LEFT_THUMB: 0x0040,
  RIGHT_THUMB: 0x0080,
  LEFT_SHOULDER: 0x0100,
  RIGHT_SHOULDER: 0x0200,
  A: 0x1000,
  B: 0x2000,
  X: 0x4000,
  Y: 0x8000,
} as const;

type VigemApi = {
  vigem_alloc: () => unknown;
  vigem_free: (client: unknown) => void;
  vigem_connect: (client: unknown) => number;
  vigem_disconnect: (client: unknown) => void;
  vigem_target_x360_alloc: () => unknown;
  vigem_target_free: (target: unknown) => void;
  vigem_target_add: (client: unknown, target: unknown) => number;
  vigem_target_remove: (client: unknown, target: unknown) => number;
  vigem_target_x360_update: (
    client: unknown,
    target: unknown,
    report: {
      wButtons: number;
      bLeftTrigger: number;
      bRightTrigger: number;
      sThumbLX: number;
      sThumbLY: number;
      sThumbRX: number;
      sThumbRY: number;
    },
  ) => number;
};

const nodeRequire = createRequire(__filename);

function findViGEmClientDll(): string | null {
  const candidates: string[] = [];

  try {
    const entry = nodeRequire.resolve("vigemclient");
    candidates.push(join(dirname(entry), "build", "Release", "ViGEmClient.dll"));
  } catch {
    // package missing
  }

  // Vendored copy next to the desktop app (survives Electron packaging / ABI mismatch)
  candidates.push(join(__dirname, "..", "..", "vendor", "vigem", "ViGEmClient.dll"));
  candidates.push(join(process.cwd(), "vendor", "vigem", "ViGEmClient.dll"));
  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, "vigem", "ViGEmClient.dll"));
  }

  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return null;
}

function loadApi(dllPath: string): VigemApi {
  const lib = koffi.load(dllPath);

  // Register once per process
  try {
    koffi.struct("GD_XUSB_REPORT", {
      wButtons: "uint16",
      bLeftTrigger: "uint8",
      bRightTrigger: "uint8",
      sThumbLX: "int16",
      sThumbLY: "int16",
      sThumbRX: "int16",
      sThumbRY: "int16",
    });
  } catch {
    // already registered
  }

  return {
    vigem_alloc: lib.func("void* __stdcall vigem_alloc()"),
    vigem_free: lib.func("void __stdcall vigem_free(void* vigem)"),
    vigem_connect: lib.func("uint32 __stdcall vigem_connect(void* vigem)"),
    vigem_disconnect: lib.func("void __stdcall vigem_disconnect(void* vigem)"),
    vigem_target_x360_alloc: lib.func("void* __stdcall vigem_target_x360_alloc()"),
    vigem_target_free: lib.func("void __stdcall vigem_target_free(void* target)"),
    vigem_target_add: lib.func("uint32 __stdcall vigem_target_add(void* vigem, void* target)"),
    vigem_target_remove: lib.func(
      "uint32 __stdcall vigem_target_remove(void* vigem, void* target)",
    ),
    vigem_target_x360_update: lib.func(
      "uint32 __stdcall vigem_target_x360_update(void* vigem, void* target, GD_XUSB_REPORT report)",
    ),
  };
}

function axisToShort(value: number): number {
  const v = Math.max(-1, Math.min(1, value));
  if (v <= 0) return Math.round(v * 32768);
  return Math.round(v * 32767);
}

function triggerToByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value * 255)));
}

function buttonsToMask(buttons: PadButtons): number {
  let mask = 0;
  if (buttons.dpadUp) mask |= XUSB.DPAD_UP;
  if (buttons.dpadDown) mask |= XUSB.DPAD_DOWN;
  if (buttons.dpadLeft) mask |= XUSB.DPAD_LEFT;
  if (buttons.dpadRight) mask |= XUSB.DPAD_RIGHT;
  if (buttons.start) mask |= XUSB.START;
  if (buttons.back) mask |= XUSB.BACK;
  if (buttons.ls) mask |= XUSB.LEFT_THUMB;
  if (buttons.rs) mask |= XUSB.RIGHT_THUMB;
  if (buttons.lb) mask |= XUSB.LEFT_SHOULDER;
  if (buttons.rb) mask |= XUSB.RIGHT_SHOULDER;
  if (buttons.a) mask |= XUSB.A;
  if (buttons.b) mask |= XUSB.B;
  if (buttons.x) mask |= XUSB.X;
  if (buttons.y) mask |= XUSB.Y;
  return mask;
}

/**
 * ViGEm Xbox 360 pad via koffi + ViGEmClient.dll (no Electron ABI / node-gyp needed).
 */
export class VigemNativePad {
  private api: VigemApi | null = null;
  private client: unknown = null;
  private target: unknown = null;
  private driverOk = false;
  private connected = false;
  private error: string | null = null;

  getStatus(): { driverOk: boolean; connected: boolean; error: string | null } {
    return {
      driverOk: this.driverOk,
      connected: this.connected,
      error: this.error,
    };
  }

  init(): { driverOk: boolean; connected: boolean; error: string | null } {
    if (process.platform !== "win32") {
      this.error = "Virtual gamepad is only supported on Windows";
      return this.getStatus();
    }

    const dllPath = findViGEmClientDll();
    if (!dllPath) {
      this.error = "ViGEmClient.dll not found next to vigemclient package";
      return this.getStatus();
    }

    try {
      this.api = loadApi(dllPath);
      this.client = this.api.vigem_alloc();
      if (!this.client) {
        this.error = "vigem_alloc failed";
        return this.getStatus();
      }

      const connectErr = this.api.vigem_connect(this.client) >>> 0;
      if (connectErr !== VIGEM_ERROR_NONE) {
        this.driverOk = false;
        this.error = `ViGEmBus connect failed (0x${connectErr.toString(16)}). Is ViGEmBus installed?`;
        this.api.vigem_free(this.client);
        this.client = null;
        return this.getStatus();
      }

      this.driverOk = true;
      this.target = this.api.vigem_target_x360_alloc();
      const addErr = this.api.vigem_target_add(this.client, this.target) >>> 0;
      if (addErr !== VIGEM_ERROR_NONE) {
        this.connected = false;
        this.error = `Failed to plug virtual Xbox pad (0x${addErr.toString(16)})`;
        this.api.vigem_target_free(this.target);
        this.target = null;
        return this.getStatus();
      }

      this.connected = true;
      this.error = null;
      this.write(
        {
          leftX: 0,
          leftY: 0,
          rightX: 0,
          rightY: 0,
          leftTrigger: 0,
          rightTrigger: 0,
        },
        DEFAULT_PAD_BUTTONS,
      );
      return this.getStatus();
    } catch (err) {
      this.driverOk = false;
      this.connected = false;
      this.error = err instanceof Error ? err.message : String(err);
      return this.getStatus();
    }
  }

  write(axes: PadAxes, buttons: PadButtons): void {
    if (!this.api || !this.client || !this.target) return;
    this.api.vigem_target_x360_update(this.client, this.target, {
      wButtons: buttonsToMask(buttons),
      bLeftTrigger: triggerToByte(axes.leftTrigger),
      bRightTrigger: triggerToByte(axes.rightTrigger),
      sThumbLX: axisToShort(axes.leftX),
      sThumbLY: axisToShort(axes.leftY),
      sThumbRX: axisToShort(axes.rightX),
      sThumbRY: axisToShort(axes.rightY),
    });
  }

  dispose(): void {
    try {
      if (this.api && this.client && this.target) {
        this.write(
          {
            leftX: 0,
            leftY: 0,
            rightX: 0,
            rightY: 0,
            leftTrigger: 0,
            rightTrigger: 0,
          },
          DEFAULT_PAD_BUTTONS,
        );
        this.api.vigem_target_remove(this.client, this.target);
        this.api.vigem_target_free(this.target);
      }
      if (this.api && this.client) {
        this.api.vigem_disconnect(this.client);
        this.api.vigem_free(this.client);
      }
    } catch {
      // ignore
    }
    this.target = null;
    this.client = null;
    this.api = null;
    this.connected = false;
  }
}
