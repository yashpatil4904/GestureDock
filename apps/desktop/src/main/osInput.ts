import koffi from "koffi";
import { clamp, type PadButtons } from "@gesturedock/protocol";
import type { PadAxes } from "./virtualPad";

const INPUT_MOUSE = 0;
const INPUT_KEYBOARD = 1;
const MOUSEEVENTF_MOVE = 0x0001;
const MOUSEEVENTF_WHEEL = 0x0800;
const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_SCANCODE = 0x0008;
const MAPVK_VK_TO_VSC = 0;

/** Named virtual keys used by the fallback mapper. */
const VK: Record<string, number> = {
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  space: 0x20,
  escape: 0x1b,
  enter: 0x0d,
  shift: 0x10,
  ctrl: 0x11,
  q: 0x51,
  e: 0x45,
  f: 0x46,
  r: 0x52,
  c: 0x43,
  v: 0x56,
  tab: 0x09,
  w: 0x57,
  a: 0x41,
  s: 0x53,
  d: 0x44,
  n: 0x4e,
};

const BUTTON_KEYS: Record<keyof PadButtons, string> = {
  a: "space",
  b: "escape",
  x: "e",
  y: "q",
  lb: "c",
  rb: "v",
  ls: "shift",
  rs: "ctrl",
  start: "enter",
  back: "tab",
  dpadUp: "up",
  dpadDown: "down",
  dpadLeft: "left",
  dpadRight: "right",
};

// Win64 INPUT: DWORD type + 4 bytes padding, then union (MOUSEINPUT is largest).
const MOUSEINPUT = koffi.struct("GD_MOUSEINPUT", {
  dx: "int32",
  dy: "int32",
  mouseData: "uint32",
  dwFlags: "uint32",
  time: "uint32",
  dwExtraInfo: "uint64",
});

const KEYBDINPUT = koffi.struct("GD_KEYBDINPUT", {
  wVk: "uint16",
  wScan: "uint16",
  dwFlags: "uint32",
  time: "uint32",
  dwExtraInfo: "uint64",
});

const HARDWAREINPUT = koffi.struct("GD_HARDWAREINPUT", {
  uMsg: "uint32",
  wParamL: "uint16",
  wParamH: "uint16",
});

const INPUT = koffi.struct("GD_INPUT", {
  type: "uint32",
  pad: "uint32",
  u: koffi.union({
    mi: MOUSEINPUT,
    ki: KEYBDINPUT,
    hi: HARDWAREINPUT,
  }),
});

const user32 = koffi.load("user32.dll");
const SendInput = user32.func(
  "uint32 __stdcall SendInput(uint32 cInputs, GD_INPUT *pInputs, int cbSize)",
);
const MapVirtualKeyW = user32.func(
  "uint32 __stdcall MapVirtualKeyW(uint32 uCode, uint32 uMapType)",
);

/**
 * Fallback OS output when ViGEm native bindings are unavailable.
 * Sticks → mouse/WASD · face buttons → common game keys
 */
export class OsInputFallback {
  private held = new Set<string>();
  private enabled = false;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  apply(axes: PadAxes, sensitivity: number, buttons?: Partial<PadButtons>): void {
    if (!this.enabled) return;

    const sens = clamp(sensitivity, 0.2, 2.5);
    const lookScale = 28 * sens;
    const dx = Math.round(axes.rightX * lookScale);
    const dy = Math.round(-axes.rightY * lookScale);
    if (dx !== 0 || dy !== 0) {
      sendMouseMove(dx, dy);
    }

    const wheel = Math.round((axes.rightTrigger - axes.leftTrigger) * 120 * sens);
    if (wheel !== 0) {
      sendMouseWheel(wheel);
    }

    syncKeySet(this.held, "a", axes.leftX < -0.28);
    syncKeySet(this.held, "d", axes.leftX > 0.28);
    syncKeySet(this.held, "w", axes.leftY > 0.28);
    syncKeySet(this.held, "s", axes.leftY < -0.28);

    if (buttons) {
      (Object.keys(BUTTON_KEYS) as Array<keyof PadButtons>).forEach((btn) => {
        syncKeySet(this.held, BUTTON_KEYS[btn], Boolean(buttons[btn]));
      });
    }
  }

  releaseAll(): void {
    for (const name of [...this.held]) {
      const vk = VK[name];
      if (vk != null) sendKey(vk, false);
    }
    this.held.clear();
  }
}

/**
 * Companion for browser racers that listen to keyboard
 * (Drift Hunters etc.: W/S/Space/N, optional A/D steer).
 */
export class RacingKeyboardAssist {
  private held = new Set<string>();
  private enabled = false;

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  apply(
    axes: PadAxes,
    buttons: Partial<PadButtons>,
    opts: { steerKeys?: boolean } = {},
  ): void {
    if (!this.enabled) return;

    const gas = axes.rightTrigger > 0.1;
    const brake = axes.leftTrigger > 0.1;

    // Drift Hunters-style keys
    syncKeySet(this.held, "w", gas);
    syncKeySet(this.held, "s", brake);
    syncKeySet(this.held, "space", Boolean(buttons.a));
    syncKeySet(this.held, "n", Boolean(buttons.b));

    // Tilt mode: also inject A/D so keyboard-only games get steer from gyro
    if (opts.steerKeys) {
      syncKeySet(this.held, "a", axes.leftX < -0.2);
      syncKeySet(this.held, "d", axes.leftX > 0.2);
      syncKeySet(this.held, "left", axes.leftX < -0.2);
      syncKeySet(this.held, "right", axes.leftX > 0.2);
    } else {
      syncKeySet(this.held, "a", false);
      syncKeySet(this.held, "d", false);
      syncKeySet(this.held, "left", false);
      syncKeySet(this.held, "right", false);
    }
  }

  releaseAll(): void {
    for (const name of [...this.held]) {
      const vk = VK[name];
      if (vk != null) sendKey(vk, false);
    }
    this.held.clear();
  }
}

function syncKeySet(held: Set<string>, name: string, down: boolean): void {
  const vk = VK[name];
  if (vk == null) return;
  if (down) {
    if (!held.has(name)) {
      sendKey(vk, true);
      held.add(name);
    }
    return;
  }
  if (held.has(name)) {
    sendKey(vk, false);
    held.delete(name);
  }
}

function sendMouseMove(dx: number, dy: number): void {
  safeSend([
    {
      type: INPUT_MOUSE,
      pad: 0,
      u: {
        mi: {
          dx,
          dy,
          mouseData: 0,
          dwFlags: MOUSEEVENTF_MOVE,
          time: 0,
          dwExtraInfo: 0,
        },
      },
    },
  ]);
}

function sendMouseWheel(delta: number): void {
  safeSend([
    {
      type: INPUT_MOUSE,
      pad: 0,
      u: {
        mi: {
          dx: 0,
          dy: 0,
          mouseData: delta,
          dwFlags: MOUSEEVENTF_WHEEL,
          time: 0,
          dwExtraInfo: 0,
        },
      },
    },
  ]);
}

/** Prefer scancodes — Unity / browser games often ignore VK-only events. */
function sendKey(vk: number, down: boolean): void {
  const scan = MapVirtualKeyW(vk, MAPVK_VK_TO_VSC) & 0xff;
  safeSend([
    {
      type: INPUT_KEYBOARD,
      pad: 0,
      u: {
        ki: {
          wVk: 0,
          wScan: scan || vk,
          dwFlags: down ? KEYEVENTF_SCANCODE : KEYEVENTF_SCANCODE | KEYEVENTF_KEYUP,
          time: 0,
          dwExtraInfo: 0,
        },
      },
    },
  ]);
}

function safeSend(events: object[]): void {
  try {
    const n = SendInput(events.length, events, koffi.sizeof(INPUT));
    if (n === 0) {
      console.error("[GestureDock] SendInput returned 0");
    }
  } catch (err) {
    console.error("[GestureDock] SendInput failed:", err);
  }
}
