import koffi from "koffi";
import { clamp, type PadButtons } from "@gesturedock/protocol";
import type { PadAxes } from "./virtualPad";

const INPUT_MOUSE = 0;
const INPUT_KEYBOARD = 1;
const MOUSEEVENTF_MOVE = 0x0001;
const MOUSEEVENTF_WHEEL = 0x0800;
const KEYEVENTF_KEYUP = 0x0002;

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

const MOUSEINPUT = koffi.struct("GD_MOUSEINPUT", {
  dx: "long",
  dy: "long",
  mouseData: "uint32_t",
  dwFlags: "uint32_t",
  time: "uint32_t",
  dwExtraInfo: "uintptr_t",
});

const KEYBDINPUT = koffi.struct("GD_KEYBDINPUT", {
  wVk: "uint16_t",
  wScan: "uint16_t",
  dwFlags: "uint32_t",
  time: "uint32_t",
  dwExtraInfo: "uintptr_t",
});

const HARDWAREINPUT = koffi.struct("GD_HARDWAREINPUT", {
  uMsg: "uint32_t",
  wParamL: "uint16_t",
  wParamH: "uint16_t",
});

const INPUT = koffi.struct("GD_INPUT", {
  type: "uint32_t",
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

    // Left stick → WASD (better for games than arrows alone)
    this.syncKey("a", axes.leftX < -0.28);
    this.syncKey("d", axes.leftX > 0.28);
    this.syncKey("w", axes.leftY > 0.28);
    this.syncKey("s", axes.leftY < -0.28);

    if (buttons) {
      (Object.keys(BUTTON_KEYS) as Array<keyof PadButtons>).forEach((btn) => {
        const keyName = BUTTON_KEYS[btn];
        // Don't fight stick-driven WASD with dpad on same keys when both active —
        // dpad still maps to arrows.
        this.syncKey(keyName, Boolean(buttons[btn]));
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

  private syncKey(name: string, down: boolean): void {
    const vk = VK[name];
    if (vk == null) return;
    if (down) {
      if (!this.held.has(name)) {
        sendKey(vk, true);
        this.held.add(name);
      }
      return;
    }
    if (this.held.has(name)) {
      sendKey(vk, false);
      this.held.delete(name);
    }
  }
}

function sendMouseMove(dx: number, dy: number): void {
  safeSend([
    {
      type: INPUT_MOUSE,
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

function sendKey(vk: number, down: boolean): void {
  safeSend([
    {
      type: INPUT_KEYBOARD,
      u: {
        ki: {
          wVk: vk,
          wScan: 0,
          dwFlags: down ? 0 : KEYEVENTF_KEYUP,
          time: 0,
          dwExtraInfo: 0,
        },
      },
    },
  ]);
}

function safeSend(events: object[]): void {
  try {
    SendInput(events.length, events, koffi.sizeof(INPUT));
  } catch (err) {
    console.error("[GestureDock] SendInput failed:", err);
  }
}
