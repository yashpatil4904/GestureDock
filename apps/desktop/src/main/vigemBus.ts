import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import koffi from "koffi";
import { DEFAULT_PAD_BUTTONS, type PadButtons } from "@gesturedock/protocol";
import type { PadAxes } from "./vigemNative";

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
  vigem_target_x360_get_user_index: (
    client: unknown,
    target: unknown,
    userIndex: Uint32Array,
  ) => number;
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

function findDll(): string | null {
  const candidates: string[] = [];
  try {
    const entry = nodeRequire.resolve("vigemclient");
    candidates.push(join(dirname(entry), "build", "Release", "ViGEmClient.dll"));
  } catch {
    //
  }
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
    vigem_target_x360_get_user_index: lib.func(
      "uint32 __stdcall vigem_target_x360_get_user_index(void* vigem, void* target, uint32* index)",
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

export interface VigemTargetHandle {
  write(axes: PadAxes, buttons: PadButtons): void;
  /** XInput slot 0–3 once Windows assigns it; null if not ready. */
  getUserIndex(): number | null;
  dispose(): void;
}

/**
 * One ViGEmBus connection, many Xbox 360 targets (P1, P2, …).
 */
export class VigemBus {
  private api: VigemApi | null = null;
  private client: unknown = null;
  private driverOk = false;
  private error: string | null = null;
  private targetCount = 0;

  getStatus(): { driverOk: boolean; error: string | null } {
    return { driverOk: this.driverOk, error: this.error };
  }

  ensureConnected(): { driverOk: boolean; error: string | null } {
    if (this.client && this.api && this.driverOk) return this.getStatus();
    if (process.platform !== "win32") {
      this.error = "Virtual gamepad is only supported on Windows";
      return this.getStatus();
    }
    const dllPath = findDll();
    if (!dllPath) {
      this.error = "ViGEmClient.dll not found";
      return this.getStatus();
    }
    try {
      this.api = loadApi(dllPath);
      this.client = this.api.vigem_alloc();
      if (!this.client) {
        this.error = "vigem_alloc failed";
        return this.getStatus();
      }
      const err = this.api.vigem_connect(this.client) >>> 0;
      if (err !== VIGEM_ERROR_NONE) {
        this.driverOk = false;
        this.error = `ViGEmBus connect failed (0x${err.toString(16)})`;
        this.api.vigem_free(this.client);
        this.client = null;
        return this.getStatus();
      }
      this.driverOk = true;
      this.error = null;
      return this.getStatus();
    } catch (e) {
      this.driverOk = false;
      this.error = e instanceof Error ? e.message : String(e);
      return this.getStatus();
    }
  }

  /** Plug in another virtual Xbox 360 controller. */
  addTarget(): VigemTargetHandle | null {
    const status = this.ensureConnected();
    if (!status.driverOk || !this.api || !this.client) return null;

    const target = this.api.vigem_target_x360_alloc();
    const addErr = this.api.vigem_target_add(this.client, target) >>> 0;
    if (addErr !== VIGEM_ERROR_NONE) {
      this.error = `Failed to plug pad (0x${addErr.toString(16)})`;
      this.api.vigem_target_free(target);
      return null;
    }
    this.targetCount += 1;
    const api = this.api;
    const client = this.client;

    const write = (axes: PadAxes, buttons: PadButtons) => {
      api.vigem_target_x360_update(client, target, {
        wButtons: buttonsToMask(buttons),
        bLeftTrigger: triggerToByte(axes.leftTrigger),
        bRightTrigger: triggerToByte(axes.rightTrigger),
        sThumbLX: axisToShort(axes.leftX),
        sThumbLY: axisToShort(axes.leftY),
        sThumbRX: axisToShort(axes.rightX),
        sThumbRY: axisToShort(axes.rightY),
      });
    };

    write(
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

    return {
      write,
      getUserIndex: () => {
        try {
          const idx = new Uint32Array(1);
          const err = api.vigem_target_x360_get_user_index(client, target, idx) >>> 0;
          if (err !== VIGEM_ERROR_NONE) return null;
          return idx[0] ?? null;
        } catch {
          return null;
        }
      },
      dispose: () => {
        try {
          write(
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
          api.vigem_target_remove(client, target);
          api.vigem_target_free(target);
        } catch {
          //
        }
        this.targetCount = Math.max(0, this.targetCount - 1);
      },
    };
  }

  dispose(): void {
    try {
      if (this.api && this.client) {
        this.api.vigem_disconnect(this.client);
        this.api.vigem_free(this.client);
      }
    } catch {
      //
    }
    this.client = null;
    this.api = null;
    this.driverOk = false;
    this.targetCount = 0;
  }
}

export const sharedVigemBus = new VigemBus();
