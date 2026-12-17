import {
  getProfile,
  isControllerProfile,
  mapMotion,
  smoothValue,
  type MotionMessage,
  type PadButtons,
  type PadStateMessage,
} from "@gesturedock/protocol";
import { OsInputFallback } from "./osInput";
import { VirtualPad, type PadAxes, type VirtualPadStatus } from "./virtualPad";

export interface ControllerHostStatus extends VirtualPadStatus {
  outputMode: "vigem" | "fallback-mouse-keys" | "idle";
  sensitivity: number;
  profileId: string;
  phoneMode: PadStateMessage["mode"] | null;
}

/**
 * Maps phone motion / pad_state → virtual pad, then ViGEm or mouse/keys fallback.
 */
export class ControllerHost {
  private pad = new VirtualPad();
  private fallback = new OsInputFallback();
  private profileId = "ctrl-game-steer";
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
    return this.getStatus();
  }

  dispose(): void {
    this.fallback.setEnabled(false);
    this.fallback.releaseAll();
    this.pad.dispose();
  }

  setProfile(profileId: string): ControllerHostStatus {
    this.profileId = profileId;
    this.smoothed = {};
    if (!isControllerProfile(profileId) || !this.pad.getStatus().armed) {
      this.fallback.setEnabled(false);
      this.pad.resetAxes();
    }
    return this.getStatus();
  }

  setArmed(armed: boolean): ControllerHostStatus {
    this.pad.setArmed(armed);
    const useFallback = armed && !this.pad.getStatus().connected;
    this.fallback.setEnabled(useFallback);
    if (!armed) {
      this.fallback.releaseAll();
      this.pad.resetAxes();
      this.lastAxes = this.pad.getStatus().axes;
      this.lastButtons = {};
    }
    return this.getStatus();
  }

  setSensitivity(value: number): ControllerHostStatus {
    this.pad.setSensitivity(value);
    return this.getStatus();
  }

  onMotion(motion: MotionMessage): ControllerHostStatus {
    // Touch pad_state is authoritative while the phone is in gamepad/wheel UI.
    // Gyro mode still uses motion → profile mapping.
    if (this.phoneMode === "gamepad" || this.phoneMode === "wheel") {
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
    this.pushFallback();
    return this.getStatus();
  }

  onPadState(state: PadStateMessage): ControllerHostStatus {
    this.phoneMode = state.mode;
    const sens = this.pad.getSensitivity();

    let leftX = state.leftX;
    let leftY = state.leftY;
    let rightX = state.rightX;
    let rightY = state.rightY;
    let leftTrigger = state.leftTrigger;
    let rightTrigger = state.rightTrigger;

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
    this.pushFallback();
    return this.getStatus();
  }

  getStatus(): ControllerHostStatus {
    const pad = this.pad.getStatus();
    let outputMode: ControllerHostStatus["outputMode"] = "idle";
    if (pad.armed) {
      outputMode = pad.connected ? "vigem" : "fallback-mouse-keys";
    }
    return {
      ...pad,
      axes: this.lastAxes,
      outputMode,
      sensitivity: this.pad.getSensitivity(),
      profileId: this.profileId,
      phoneMode: this.phoneMode,
    };
  }

  private pushFallback(): void {
    const status = this.pad.getStatus();
    if (status.armed && !status.connected) {
      this.fallback.setEnabled(true);
      this.fallback.apply(this.lastAxes, this.pad.getSensitivity(), this.lastButtons);
    } else if (!status.armed) {
      this.fallback.setEnabled(false);
    } else {
      this.fallback.setEnabled(false);
    }
  }
}
