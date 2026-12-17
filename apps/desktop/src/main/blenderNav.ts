import koffi from "koffi";
import { applyDeadzone, clamp } from "@gesturedock/protocol";

const INPUT_MOUSE = 0;
const MOUSEEVENTF_MOVE = 0x0001;
const MOUSEEVENTF_MIDDLEDOWN = 0x0020;
const MOUSEEVENTF_MIDDLEUP = 0x0040;
const MOUSEEVENTF_WHEEL = 0x0800;

const MOUSEINPUT = koffi.struct("GD_BL_MOUSEINPUT", {
  dx: "long",
  dy: "long",
  mouseData: "uint32_t",
  dwFlags: "uint32_t",
  time: "uint32_t",
  dwExtraInfo: "uintptr_t",
});

const INPUT = koffi.struct("GD_BL_INPUT", {
  type: "uint32_t",
  u: koffi.union({
    mi: MOUSEINPUT,
  }),
});

const user32 = koffi.load("user32.dll");
const SendInput = user32.func(
  "uint32 __stdcall SendInput(uint32 cInputs, GD_BL_INPUT *pInputs, int cbSize)",
);

export interface BlenderNavSample {
  /** Relative degrees from phone calibration zero. */
  alpha: number;
  beta: number;
  gamma: number;
}

export interface BlenderNavStatus {
  enabled: boolean;
  orbiting: boolean;
  orbitX: number;
  orbitY: number;
  zoom: number;
}

/**
 * Drives Blender's viewport like a 3D navigation device:
 * calibrated relative tilt → middle-mouse orbit, twist → scroll zoom.
 *
 * Neutral (after Calibrate) = no view change. Focus a Blender 3D Viewport first.
 */
export class BlenderNavInput {
  private enabled = false;
  private mmbHeld = false;
  private orbitX = 0;
  private orbitY = 0;
  private zoom = 0;
  private smoothX = 0;
  private smoothY = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.release();
  }

  getStatus(): BlenderNavStatus {
    return {
      enabled: this.enabled,
      orbiting: this.mmbHeld,
      orbitX: this.orbitX,
      orbitY: this.orbitY,
      zoom: this.zoom,
    };
  }

  /**
   * @param sample relative orientation in degrees (phone already subtracted calibrate zero)
   * @param sensitivity 0.2–2.5
   */
  apply(sample: BlenderNavSample, sensitivity: number): BlenderNavStatus {
    if (!this.enabled) {
      this.release();
      return this.getStatus();
    }

    const sens = clamp(sensitivity, 0.2, 2.5);

    // Landscape-friendly mapping (phone held roughly flat / landscape):
    // gamma = left/right tilt → horizontal orbit
    // beta  = forward/back tip → vertical orbit
    // alpha = twist → zoom
    const rawX = applyDeadzone(clamp(sample.gamma, -50, 50), 2.5);
    const rawY = applyDeadzone(clamp(sample.beta, -40, 40), 2.5);
    const rawZ = applyDeadzone(clamp(sample.alpha, -80, 80), 6);

    // Convert degrees → pixels/frame (rate control while held off neutral)
    const targetX = (rawX / 50) * 18 * sens;
    const targetY = (-rawY / 40) * 18 * sens;
    this.smoothX += (targetX - this.smoothX) * 0.45;
    this.smoothY += (targetY - this.smoothY) * 0.45;

    const dx = Math.round(this.smoothX);
    const dy = Math.round(this.smoothY);
    this.orbitX = this.smoothX;
    this.orbitY = this.smoothY;
    this.zoom = rawZ;

    const orbitActive = Math.abs(dx) >= 1 || Math.abs(dy) >= 1;

    if (orbitActive) {
      if (!this.mmbHeld) {
        sendMouseButton(true);
        this.mmbHeld = true;
      }
      sendMouseMove(dx, dy);
    } else if (this.mmbHeld) {
      sendMouseButton(false);
      this.mmbHeld = false;
      this.smoothX = 0;
      this.smoothY = 0;
    }

    // Twist → zoom (scroll wheel). Small deadzone already applied.
    if (Math.abs(rawZ) > 8) {
      const wheel = Math.round((rawZ / 80) * 140 * sens);
      if (wheel !== 0) sendMouseWheel(wheel);
    }

    return this.getStatus();
  }

  release(): void {
    if (this.mmbHeld) {
      sendMouseButton(false);
      this.mmbHeld = false;
    }
    this.smoothX = 0;
    this.smoothY = 0;
    this.orbitX = 0;
    this.orbitY = 0;
    this.zoom = 0;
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

function sendMouseButton(down: boolean): void {
  safeSend([
    {
      type: INPUT_MOUSE,
      u: {
        mi: {
          dx: 0,
          dy: 0,
          mouseData: 0,
          dwFlags: down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP,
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

function safeSend(events: object[]): void {
  try {
    SendInput(events.length, events, koffi.sizeof(INPUT));
  } catch (err) {
    console.error("[GestureDock] BlenderNav SendInput failed:", err);
  }
}
