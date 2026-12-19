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
  type PlayerSlot,
} from "@gesturedock/protocol";
import { BlenderNavInput } from "./blenderNav";
import { OsInputFallback, RacingKeyboardAssist } from "./osInput";
import { VirtualPad, type PadAxes, type VirtualPadStatus } from "./virtualPad";

export interface SlotView {
  connected: boolean;
  armed: boolean;
  active: boolean;
  axes: PadAxes;
  buttons: PadButtons;
  phoneMode: PadStateMessage["mode"] | null;
  xInputIndex: number | null;
}

export interface ControllerHostStatus extends VirtualPadStatus {
  outputMode: "vigem" | "vigem+keys" | "fallback-mouse-keys" | "blender-object" | "idle";
  sensitivity: number;
  profileId: string;
  phoneMode: PadStateMessage["mode"] | null;
  blenderOrbiting: boolean;
  /** Live state for each virtual Xbox pad. */
  slots: { 1: SlotView; 2: SlotView };
  /** Last slot that received pad_state. */
  focusSlot: PlayerSlot;
}

function isTouchPadMode(mode: PhoneControlMode | null | undefined): boolean {
  return mode === "gamepad" || mode === "wheel" || mode === "gyro";
}

const ZERO_AXES: PadAxes = {
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
  leftTrigger: 0,
  rightTrigger: 0,
};

/**
 * Routes phone input to Blender 3D nav or dual Xbox pads (P1 / P2).
 */
export class ControllerHost {
  private pads: Record<PlayerSlot, VirtualPad> = {
    1: new VirtualPad(),
    2: new VirtualPad(),
  };
  private fallback = new OsInputFallback();
  private racingKeys = new RacingKeyboardAssist();
  private blender = new BlenderNavInput();
  private profileId = BLENDER_NAV_PROFILE_ID;
  private smoothed: Record<string, number> = {};
  private lastButtons: Record<PlayerSlot, PadButtons> = {
    1: { ...DEFAULT_PAD_BUTTONS },
    2: { ...DEFAULT_PAD_BUTTONS },
  };
  private phoneMode: Record<PlayerSlot, PadStateMessage["mode"] | null> = {
    1: null,
    2: null,
  };
  private lastAxes: Record<PlayerSlot, PadAxes> = {
    1: { ...ZERO_AXES },
    2: { ...ZERO_AXES },
  };
  private focusSlot: PlayerSlot = 1;
  private slotActive: Record<PlayerSlot, boolean> = { 1: false, 2: false };

  init(): ControllerHostStatus {
    // Plug P1 only at startup. P2 is plugged when the second phone joins —
    // Xbox / Game Pass often merges two simultaneous ViGEm pads into "Player 1".
    this.pads[1].init();
    this.fallback.setEnabled(false);
    this.racingKeys.setEnabled(false);
    this.blender.setEnabled(false);
    return this.getStatus();
  }

  /** Ensure the ViGEm target for this slot exists (lazy P2). */
  ensurePad(slot: PlayerSlot): VirtualPadStatus {
    const pad = this.pads[slot];
    if (pad.getStatus().connected) return pad.getStatus();
    return pad.init();
  }

  dispose(): void {
    this.fallback.setEnabled(false);
    this.fallback.releaseAll();
    this.racingKeys.setEnabled(false);
    this.racingKeys.releaseAll();
    this.blender.setEnabled(false);
    this.blender.release();
    this.pads[1].dispose();
    this.pads[2].dispose();
  }

  setProfile(profileId: string): ControllerHostStatus {
    this.profileId = profileId;
    this.smoothed = {};
    this.syncOutputRouting();
    if (!this.pads[1].getStatus().armed) {
      this.resetSlot(1);
      this.resetSlot(2);
      this.blender.release();
    }
    return this.getStatus();
  }

  setArmed(armed: boolean): ControllerHostStatus {
    this.pads[1].setArmed(armed);
    this.pads[2].setArmed(armed);
    if (!armed) {
      this.fallback.setEnabled(false);
      this.fallback.releaseAll();
      this.racingKeys.setEnabled(false);
      this.racingKeys.releaseAll();
      this.blender.setEnabled(false);
      this.blender.release();
      this.resetSlot(1);
      this.resetSlot(2);
    } else {
      this.syncOutputRouting();
    }
    return this.getStatus();
  }

  setSensitivity(value: number): ControllerHostStatus {
    this.pads[1].setSensitivity(value);
    this.pads[2].setSensitivity(value);
    return this.getStatus();
  }

  /** Clear a pad when that phone disconnects. */
  releaseSlot(slot: PlayerSlot): ControllerHostStatus {
    this.resetSlot(slot);
    this.slotActive[slot] = false;
    this.phoneMode[slot] = null;
    if (slot === 1) {
      this.racingKeys.setEnabled(false);
      this.racingKeys.releaseAll();
    }
    this.syncOutputRouting();
    return this.getStatus();
  }

  onMotion(motion: MotionMessage): ControllerHostStatus {
    const slot: PlayerSlot = 1;
    if (isTouchPadMode(this.phoneMode[slot]) && this.phoneMode[slot] !== "gyro") {
      return this.getStatus();
    }

    if (this.isBlenderObjectActive()) {
      this.blender.setEnabled(false);
      this.blender.release();
      this.fallback.setEnabled(false);
      return this.getStatus();
    }

    if (!isControllerProfile(this.profileId) && this.phoneMode[slot] !== "gyro") {
      return this.getStatus();
    }

    if (this.phoneMode[slot] === "gyro") {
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

    this.lastAxes[slot] = this.pads[slot].applyMapped(blended);
    this.pushGamepadFallback();
    return this.getStatus();
  }

  onPadState(state: PadStateMessage, slotOverride?: PlayerSlot): ControllerHostStatus {
    const slot: PlayerSlot = slotOverride ?? state.playerSlot ?? 1;
    this.focusSlot = slot;
    this.slotActive[slot] = true;

    this.ensurePad(slot);
    const pad = this.pads[slot];
    const prevMode = this.phoneMode[slot];
    this.phoneMode[slot] = state.mode;

    if (isTouchPadMode(state.mode) && !isTouchPadMode(prevMode)) {
      if (!pad.getStatus().armed) {
        pad.setArmed(true);
        // Keep both pads armed together for co-op
        this.pads[1].setArmed(true);
        this.pads[2].setArmed(true);
      }
      this.syncOutputRouting();
    }

    if (state.mode === "blender") {
      if (isTouchPadMode(prevMode) && pad.getStatus().armed) {
        // Blender is P1-oriented; don't disarm P2 mid-match
        if (slot === 1) {
          this.pads[1].setArmed(false);
        }
      }
      if (slot === 1) {
        this.racingKeys.setEnabled(false);
        this.syncOutputRouting();
      }
      return this.getStatus();
    }

    if (slot === 1) {
      this.blender.setEnabled(false);
      this.blender.release();
    }

    const sens = pad.getSensitivity();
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

    this.lastButtons[slot] = { ...DEFAULT_PAD_BUTTONS, ...state.buttons };
    this.lastAxes[slot] = pad.applyPad(
      {
        leftX: leftX * stickScale,
        leftY: leftY * stickScale,
        rightX: rightX * stickScale,
        rightY: rightY * stickScale,
        leftTrigger,
        rightTrigger,
      },
      this.lastButtons[slot],
    );

    if (slot === 1) {
      this.pushGamepadFallback();
      this.pushRacingKeys();
    }
    return this.getStatus();
  }

  getStatus(): ControllerHostStatus {
    const pad1 = this.pads[1].getStatus();
    const pad2 = this.pads[2].getStatus();
    const focus = this.focusSlot;
    const blender = this.blender.getStatus();
    const focusMode = this.phoneMode[focus];

    let outputMode: ControllerHostStatus["outputMode"] = "idle";
    if (this.isBlenderObjectActive()) {
      outputMode = "blender-object";
    } else if (pad1.armed || pad2.armed) {
      if (
        (pad1.connected || pad2.connected) &&
        (focusMode === "wheel" || focusMode === "gyro")
      ) {
        outputMode = "vigem+keys";
      } else if (pad1.connected || pad2.connected) {
        outputMode = "vigem";
      } else {
        outputMode = "fallback-mouse-keys";
      }
    }

    const focusPad = focus === 2 ? pad2 : pad1;
    return {
      driverOk: pad1.driverOk || pad2.driverOk,
      connected: pad1.connected || pad2.connected,
      armed: pad1.armed || pad2.armed,
      error: pad1.error ?? pad2.error,
      axes: this.lastAxes[focus],
      buttons: this.lastButtons[focus],
      xInputIndex: focusPad.xInputIndex,
      outputMode,
      sensitivity: this.pads[1].getSensitivity(),
      profileId: this.profileId,
      phoneMode: focusMode,
      blenderOrbiting: blender.orbiting,
      focusSlot: focus,
      slots: {
        1: this.slotView(1, pad1),
        2: this.slotView(2, pad2),
      },
    };
  }

  private slotView(slot: PlayerSlot, pad: VirtualPadStatus): SlotView {
    return {
      connected: pad.connected,
      armed: pad.armed,
      active: this.slotActive[slot],
      axes: { ...this.lastAxes[slot] },
      buttons: { ...this.lastButtons[slot] },
      phoneMode: this.phoneMode[slot],
      xInputIndex: pad.xInputIndex,
    };
  }

  private resetSlot(slot: PlayerSlot): void {
    this.pads[slot].resetAll();
    this.lastAxes[slot] = { ...ZERO_AXES };
    this.lastButtons[slot] = { ...DEFAULT_PAD_BUTTONS };
  }

  private isBlenderObjectActive(): boolean {
    if (this.phoneMode[1] === "blender") return true;
    if (isTouchPadMode(this.phoneMode[1]) || isTouchPadMode(this.phoneMode[2])) return false;
    return isBlenderNavProfile(this.profileId);
  }

  private syncOutputRouting(): void {
    const armed = this.pads[1].getStatus().armed || this.pads[2].getStatus().armed;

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
      this.fallback.setEnabled(!this.pads[1].getStatus().connected);
      const racing =
        this.phoneMode[1] === "wheel" || this.phoneMode[1] === "gyro";
      this.racingKeys.setEnabled(racing);
    }
  }

  private pushGamepadFallback(): void {
    if (this.isBlenderObjectActive()) {
      this.fallback.setEnabled(false);
      return;
    }
    const status = this.pads[1].getStatus();
    if (status.armed && !status.connected) {
      this.fallback.setEnabled(true);
      this.fallback.apply(
        this.lastAxes[1],
        this.pads[1].getSensitivity(),
        this.lastButtons[1],
      );
    } else {
      this.fallback.setEnabled(false);
    }
  }

  private pushRacingKeys(): void {
    const racing =
      this.phoneMode[1] === "wheel" || this.phoneMode[1] === "gyro";
    if (!racing || !this.pads[1].getStatus().armed) {
      this.racingKeys.setEnabled(false);
      return;
    }
    this.racingKeys.setEnabled(true);
    this.racingKeys.apply(this.lastAxes[1], this.lastButtons[1], {
      steerKeys: this.phoneMode[1] === "gyro",
    });
  }
}
