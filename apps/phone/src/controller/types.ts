import type { PadButtons, PhoneControlMode } from "@gesturedock/protocol";

export type { PhoneControlMode };

export interface ControllerState {
  mode: PhoneControlMode;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  leftTrigger: number;
  rightTrigger: number;
  wheel: number;
  buttons: PadButtons;
}

export function emptyButtons(): PadButtons {
  return {
    a: false,
    b: false,
    x: false,
    y: false,
    lb: false,
    rb: false,
    ls: false,
    rs: false,
    start: false,
    back: false,
    dpadUp: false,
    dpadDown: false,
    dpadLeft: false,
    dpadRight: false,
  };
}
