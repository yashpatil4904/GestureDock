import {
  BLENDER_NAV_PROFILE_ID,
  getProfile,
  isBlenderNavProfile,
  isControllerProfile,
  mapMotion,
  smoothValue,
  type MotionMessage,
  type PadButtons,
  type PadStateMessage,
} from "@gesturedock/protocol";
import { BlenderNavInput } from "./blenderNav";
import { OsInputFallback } from "./osInput";
import { VirtualPad, type PadAxes, type VirtualPadStatus } from "./virtualPad";

export interface ControllerHostStatus extends VirtualPadStatus {
  outputMode: "vigem" | "fallback-mouse-keys" | "blender-object" | "idle";
  sensitivity: number;
  profileId: string;
  phoneMode: PadStateMessage["mode"] | null;
  blenderOrbiting: boolean;
}

/**
 * Routes phone input to Blender 3D nav (MMB orbit) or gamepad-style output.
 */
export class ControllerHost {
  private pad = new VirtualPad();
  private fallback = new OsInputFallback();
  private blender = new BlenderNavInput();
  private profileId = BLENDER_NAV_PROFILE_ID;
  private smoothed: Record<string, number> = {};
  private lastButtons: Partial<PadButtons> = {};
  private phoneMode: PadStateMessage["mode"] | null = null;
  private lastAxes: PadAxes = {
    leftX: 0,
    leftY: 0,
    rightX: 0,
    rightY: 0,
    leftTrigger: 0,
    rightTrigger: 0,
  };

  init(): ControllerHostStatus {
    this.pad.init();
    this.fallback.setEnabled(false);
    this.blender.setEnabled(false);
    return this.getStatus();
  }

  dispose(): void {
    this.fallback.setEnabled(false);
    this.fallback.releaseAll();
    this.blender.setEnabled(false);
    this.blender.release();
    this.pad.dispose();
  }

  setProfile(profileId: string): ControllerHostStatus {
    this.profileId = profileId;
    this.smoothed = {};
    this.syncOutputRouting();
    if (!this.pad.getStatus().armed) {
      this.pad.resetAxes();
      this.blender.release();
    }
    return this.getStatus();
  }

  setArmed(armed: boolean): ControllerHostStatus {
    this.pad.setArmed(armed);
    if (!armed) {
      this.fallback.setEnabled(false);
      this.fallback.releaseAll();
      this.blender.setEnabled(false);
      this.blender.release();
      this.pad.resetAxes();
      this.lastAxes = this.pad.getStatus().axes;
      this.lastButtons = {};
    } else {
      this.syncOutputRouting();
    }
    return this.getStatus();
  }

  setSensitivity(value: number): ControllerHostStatus {
    this.pad.setSensitivity(value);
    return this.getStatus();
  }

  onMotion(motion: MotionMessage): ControllerHostStatus {
    const blenderActive =
      this.phoneMode === "blender" || isBlenderNavProfile(this.profileId);

    // Touch gamepad/wheel owns the stream
    if (
      !blenderActive &&
      (this.phoneMode === "gamepad" || this.phoneMode === "wheel")
    ) {
      return this.getStatus();
    }

    if (blenderActive) {
      // Object rotation is applied by the Blender addon via GET /orient.
      // Do not drive MMB viewport orbit in this mode.
      this.blender.setEnabled(false);
      this.blender.release();
      this.fallback.setEnabled(false);
      return this.getStatus();
    }

    if (!isControllerProfile(this.profileId) && this.phoneMode !== "gyro") {
      return this.getStatus();
    }

    const profile = getProfile(this.profileId) ?? getProfile("ctrl-game-steer");
    if (!profile) return this.getStatus();

    const mapped = mapMotion(motion, profile);
    const blended: Record<string, number> = {};
    for (const [key, value] of Object.entries(mapped)) {
      blended[key] = smoothValue(this.smoothed[key] ?? value, value, 0.4);
    }
    this.smoothed = blended;

    this.lastAxes = this.pad.applyMapped(blended);
    this.pushGamepadFallback();
    return this.getStatus();
  }

  onPadState(state: PadStateMessage): ControllerHostStatus {
    this.phoneMode = state.mode;

    if (state.mode === "blender") {
      // Blender mode streams motion separately; ignore pad axes.
      this.syncOutputRouting();
      return this.getStatus();
    }

    this.blender.setEnabled(false);
    this.blender.release();

    const sens = this.pad.getSensitivity();
    let leftX = state.leftX;
    let leftY = state.leftY;
    let rightX = state.rightX;
    let rightY = state.rightY;
    const leftTrigger = state.leftTrigger;
    const rightTrigger = state.rightTrigger;

    if (state.mode === "wheel" && state.wheel != null) {
      leftX = state.wheel;
    }

    this.lastAxes = this.pad.applyAxes({
      leftX: leftX * sens,
      leftY: leftY * sens,
      rightX: rightX * sens,
      rightY: rightY * sens,
      leftTrigger,
      rightTrigger,
    });
    this.lastButtons = state.buttons ?? {};
    this.pushGamepadFallback();
    return this.getStatus();
  }

  getStatus(): ControllerHostStatus {
    const pad = this.pad.getStatus();
    const blender = this.blender.getStatus();
    const blenderObject =
      this.phoneMode === "blender" || isBlenderNavProfile(this.profileId);
    let outputMode: ControllerHostStatus["outputMode"] = "idle";
    if (blenderObject) {
      // Addon polls /orient — no Arm / OS injection required
      outputMode = "blender-object";
    } else if (pad.armed) {
      outputMode = pad.connected ? "vigem" : "fallback-mouse-keys";
    }
    return {
      ...pad,
      axes: this.lastAxes,
      outputMode,
      sensitivity: this.pad.getSensitivity(),
      profileId: this.profileId,
      phoneMode: this.phoneMode,
      blenderOrbiting: blender.orbiting,
    };
  }

  private syncOutputRouting(): void {
    const armed = this.pad.getStatus().armed;
    const blenderActive =
      this.phoneMode === "blender" || isBlenderNavProfile(this.profileId);

    if (!armed) {
      this.blender.setEnabled(false);
      this.fallback.setEnabled(false);
      return;
    }

    if (blenderActive) {
      this.blender.setEnabled(false);
      this.blender.release();
      this.fallback.setEnabled(false);
      this.fallback.releaseAll();
    } else {
      this.blender.setEnabled(false);
      this.blender.release();
      this.fallback.setEnabled(!this.pad.getStatus().connected);
    }
  }

  private pushGamepadFallback(): void {
    const status = this.pad.getStatus();
    if (isBlenderNavProfile(this.profileId) || this.phoneMode === "blender") {
      this.fallback.setEnabled(false);
      return;
    }
    if (status.armed && !status.connected) {
      this.fallback.setEnabled(true);
      this.fallback.apply(this.lastAxes, this.pad.getSensitivity(), this.lastButtons);
    } else {
      this.fallback.setEnabled(false);
    }
  }
}
