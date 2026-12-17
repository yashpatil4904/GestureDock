import {
  BLENDER_NAV_PROFILE_ID,
  DEFAULT_PAD_BUTTONS,
  getProfile,
  isBlenderNavProfile,
  isControllerProfile,
  mapMotion,
  smoothValue,
  type MotionMessage,
  type PadButtons,
  type PadStateMessage,
  type PhoneControlMode,
} from "@gesturedock/protocol";
import { BlenderNavInput } from "./blenderNav";
import { OsInputFallback, RacingKeyboardAssist } from "./osInput";
import { VirtualPad, type PadAxes, type VirtualPadStatus } from "./virtualPad";

export interface ControllerHostStatus extends VirtualPadStatus {
  outputMode: "vigem" | "vigem+keys" | "fallback-mouse-keys" | "blender-object" | "idle";
  sensitivity: number;
  profileId: string;
  phoneMode: PadStateMessage["mode"] | null;
  blenderOrbiting: boolean;
}

function isTouchPadMode(mode: PhoneControlMode | null | undefined): boolean {
  return mode === "gamepad" || mode === "wheel" || mode === "gyro";
}

/**
 * Routes phone input to Blender 3D nav (MMB orbit) or gamepad-style output.
 */
export class ControllerHost {
  private pad = new VirtualPad();
  private fallback = new OsInputFallback();
  private racingKeys = new RacingKeyboardAssist();
  private blender = new BlenderNavInput();
  private profileId = BLENDER_NAV_PROFILE_ID;
  private smoothed: Record<string, number> = {};
  private lastButtons: PadButtons = { ...DEFAULT_PAD_BUTTONS };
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
    this.racingKeys.setEnabled(false);
    this.blender.setEnabled(false);
    return this.getStatus();
  }

  dispose(): void {
    this.fallback.setEnabled(false);
    this.fallback.releaseAll();
    this.racingKeys.setEnabled(false);
    this.racingKeys.releaseAll();
    this.blender.setEnabled(false);
    this.blender.release();
    this.pad.dispose();
  }

  setProfile(profileId: string): ControllerHostStatus {
    this.profileId = profileId;
    this.smoothed = {};
    this.syncOutputRouting();
    if (!this.pad.getStatus().armed) {
      this.pad.resetAll();
      this.blender.release();
      this.lastAxes = this.pad.getStatus().axes;
      this.lastButtons = { ...DEFAULT_PAD_BUTTONS };
    }
    return this.getStatus();
  }

  setArmed(armed: boolean): ControllerHostStatus {
    this.pad.setArmed(armed);
    if (!armed) {
      this.fallback.setEnabled(false);
      this.fallback.releaseAll();
      this.racingKeys.setEnabled(false);
      this.racingKeys.releaseAll();
      this.blender.setEnabled(false);
      this.blender.release();
      this.pad.resetAll();
      this.lastAxes = this.pad.getStatus().axes;
      this.lastButtons = { ...DEFAULT_PAD_BUTTONS };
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
    if (isTouchPadMode(this.phoneMode) && this.phoneMode !== "gyro") {
      return this.getStatus();
    }

    if (this.isBlenderObjectActive()) {
      this.blender.setEnabled(false);
      this.blender.release();
      this.fallback.setEnabled(false);
      return this.getStatus();
    }

    if (!isControllerProfile(this.profileId) && this.phoneMode !== "gyro") {
      return this.getStatus();
    }

    if (this.phoneMode === "gyro") {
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
    const prevMode = this.phoneMode;
    this.phoneMode = state.mode;

    if (isTouchPadMode(state.mode) && !isTouchPadMode(prevMode)) {
      if (!this.pad.getStatus().armed) {
        this.pad.setArmed(true);
      }
      this.syncOutputRouting();
    }

    if (state.mode === "blender") {
      if (isTouchPadMode(prevMode) && this.pad.getStatus().armed) {
        this.pad.setArmed(false);
      }
      this.racingKeys.setEnabled(false);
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
      leftY = 0;
      rightX = 0;
      rightY = 0;
    }

    const stickScale = state.mode === "wheel" ? 1 : sens;

    this.lastButtons = { ...DEFAULT_PAD_BUTTONS, ...state.buttons };
    this.lastAxes = this.pad.applyPad(
      {
        leftX: leftX * stickScale,
        leftY: leftY * stickScale,
        rightX: rightX * stickScale,
        rightY: rightY * stickScale,
        leftTrigger,
        rightTrigger,
      },
      this.lastButtons,
    );
    this.pushGamepadFallback();
    this.pushRacingKeys();
    return this.getStatus();
  }

  getStatus(): ControllerHostStatus {
    const pad = this.pad.getStatus();
    const blender = this.blender.getStatus();
    let outputMode: ControllerHostStatus["outputMode"] = "idle";
    if (this.isBlenderObjectActive()) {
      outputMode = "blender-object";
    } else if (pad.armed) {
      if (pad.connected && (this.phoneMode === "wheel" || this.phoneMode === "gyro")) {
        outputMode = "vigem+keys";
      } else if (pad.connected) {
        outputMode = "vigem";
      } else {
        outputMode = "fallback-mouse-keys";
      }
    }
    return {
      ...pad,
      axes: this.lastAxes,
      buttons: this.lastButtons,
      outputMode,
      sensitivity: this.pad.getSensitivity(),
      profileId: this.profileId,
      phoneMode: this.phoneMode,
      blenderOrbiting: blender.orbiting,
    };
  }

  private isBlenderObjectActive(): boolean {
    if (this.phoneMode === "blender") return true;
    if (isTouchPadMode(this.phoneMode)) return false;
    return isBlenderNavProfile(this.profileId);
  }

  private syncOutputRouting(): void {
    const armed = this.pad.getStatus().armed;

    if (!armed) {
      this.blender.setEnabled(false);
      this.fallback.setEnabled(false);
      this.racingKeys.setEnabled(false);
      return;
    }

    if (this.isBlenderObjectActive()) {
      this.blender.setEnabled(false);
      this.blender.release();
      this.fallback.setEnabled(false);
      this.fallback.releaseAll();
      this.racingKeys.setEnabled(false);
      this.racingKeys.releaseAll();
    } else {
      this.blender.setEnabled(false);
      this.blender.release();
      this.fallback.setEnabled(!this.pad.getStatus().connected);
      const racing = this.phoneMode === "wheel" || this.phoneMode === "gyro";
      this.racingKeys.setEnabled(racing);
    }
  }

  private pushGamepadFallback(): void {
    if (this.isBlenderObjectActive()) {
      this.fallback.setEnabled(false);
      return;
    }
    const status = this.pad.getStatus();
    if (status.armed && !status.connected) {
      this.fallback.setEnabled(true);
      this.fallback.apply(this.lastAxes, this.pad.getSensitivity(), this.lastButtons);
    } else {
      this.fallback.setEnabled(false);
    }
  }

  private pushRacingKeys(): void {
    const racing = this.phoneMode === "wheel" || this.phoneMode === "gyro";
    if (!racing || !this.pad.getStatus().armed) {
      this.racingKeys.setEnabled(false);
      return;
    }
    this.racingKeys.setEnabled(true);
    // Gyro/tilt: also send A/D from steer. Wheel: stick already steers via ViGEm.
    this.racingKeys.apply(this.lastAxes, this.lastButtons, {
      steerKeys: this.phoneMode === "gyro",
    });
  }
}
