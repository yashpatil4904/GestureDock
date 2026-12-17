export type GamepadWidgetId =
  | "back"
  | "start"
  | "edit"
  | "reset"
  | "lt"
  | "lb"
  | "rt"
  | "rb"
  | "dpad"
  | "face"
  | "leftStick"
  | "rightStick";

export type WidgetPose = {
  /** Left edge as % of container width */
  x: number;
  /** Top edge as % of container height */
  y: number;
  /** Width as % of container width */
  w: number;
  /** Height as % of container height (sticks/dpad/face use aspect via CSS when needed) */
  h: number;
};

export type GamepadLayout = Record<GamepadWidgetId, WidgetPose>;

const STORAGE_KEY = "gesturedock.gamepadLayout.v2";

/** Default layout matching the reference screenshot (landscape). */
export const DEFAULT_GAMEPAD_LAYOUT: GamepadLayout = {
  back: { x: 36, y: 5, w: 11, h: 11 },
  edit: { x: 48.5, y: 4, w: 15, h: 10 },
  start: { x: 65, y: 5, w: 11, h: 11 },
  reset: { x: 51.5, y: 15, w: 9, h: 7 },

  lt: { x: 2.5, y: 20, w: 10, h: 15 },
  lb: { x: 2.5, y: 37, w: 10, h: 12 },
  dpad: { x: 14, y: 20, w: 24, h: 38 },
  leftStick: { x: 10, y: 60, w: 28, h: 34 },

  rt: { x: 87.5, y: 20, w: 10, h: 15 },
  rb: { x: 87.5, y: 37, w: 10, h: 12 },
  face: { x: 62, y: 18, w: 24, h: 40 },
  rightStick: { x: 62, y: 60, w: 28, h: 34 },
};

export function loadGamepadLayout(): GamepadLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GAMEPAD_LAYOUT };
    const parsed = JSON.parse(raw) as Partial<GamepadLayout>;
    return { ...DEFAULT_GAMEPAD_LAYOUT, ...parsed };
  } catch {
    return { ...DEFAULT_GAMEPAD_LAYOUT };
  }
}

export function saveGamepadLayout(layout: GamepadLayout): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
}

export function resetGamepadLayout(): GamepadLayout {
  const next = { ...DEFAULT_GAMEPAD_LAYOUT };
  saveGamepadLayout(next);
  return next;
}
