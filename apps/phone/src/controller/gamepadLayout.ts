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
export type LayoutOrientation = "portrait" | "landscape";

const LANDSCAPE_KEY = "gesturedock.gamepadLayout.v3";
const PORTRAIT_KEY = "gesturedock.gamepadLayout.portrait.v1";

export const SQUARE_WIDGETS = new Set<GamepadWidgetId>(["dpad", "face", "leftStick", "rightStick"]);

/** Default layout matching the reference screenshot (landscape). */
export const DEFAULT_GAMEPAD_LAYOUT: GamepadLayout = {
  back: { x: 34, y: 3.5, w: 12, h: 12 },
  edit: { x: 47.5, y: 3, w: 16, h: 11 },
  start: { x: 65.5, y: 3.5, w: 12, h: 12 },
  reset: { x: 45.5, y: 15, w: 10, h: 8 },

  lt: { x: 2, y: 22, w: 11, h: 16 },
  lb: { x: 2, y: 40, w: 11, h: 14 },
  dpad: { x: 14.5, y: 17, w: 17.5, h: 40 },
  leftStick: { x: 3, y: 60, w: 17.5, h: 34 },

  rt: { x: 87, y: 22, w: 11, h: 16 },
  rb: { x: 87, y: 40, w: 11, h: 14 },
  face: { x: 68, y: 15, w: 17.5, h: 40 },
  rightStick: { x: 79.5, y: 60, w: 17.5, h: 34 },
};

/** Portrait phone layout: shoulders on top, sticks along the bottom. */
export const PORTRAIT_GAMEPAD_LAYOUT: GamepadLayout = {
  back: { x: 3, y: 2.5, w: 24, h: 7 },
  edit: { x: 30, y: 2, w: 40, h: 7.5 },
  start: { x: 73, y: 2.5, w: 24, h: 7 },
  reset: { x: 36, y: 10.5, w: 28, h: 6 },

  lt: { x: 3, y: 18.5, w: 20, h: 9 },
  lb: { x: 3, y: 28.5, w: 20, h: 8 },
  rt: { x: 77, y: 18.5, w: 20, h: 9 },
  rb: { x: 77, y: 28.5, w: 20, h: 8 },

  dpad: { x: 4, y: 39, w: 42, h: 24 },
  face: { x: 54, y: 39, w: 42, h: 24 },
  leftStick: { x: 6, y: 66, w: 40, h: 24 },
  rightStick: { x: 54, y: 66, w: 40, h: 24 },
};

export function layoutOrientation(width = window.innerWidth, height = window.innerHeight): LayoutOrientation {
  return height >= width ? "portrait" : "landscape";
}

function storageKey(orientation: LayoutOrientation): string {
  return orientation === "portrait" ? PORTRAIT_KEY : LANDSCAPE_KEY;
}

export function defaultGamepadLayout(orientation: LayoutOrientation): GamepadLayout {
  return orientation === "portrait" ? { ...PORTRAIT_GAMEPAD_LAYOUT } : { ...DEFAULT_GAMEPAD_LAYOUT };
}

export function loadGamepadLayout(orientation: LayoutOrientation = layoutOrientation()): GamepadLayout {
  const fallback = defaultGamepadLayout(orientation);
  try {
    const raw = localStorage.getItem(storageKey(orientation));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GamepadLayout>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function saveGamepadLayout(
  layout: GamepadLayout,
  orientation: LayoutOrientation = layoutOrientation(),
): void {
  localStorage.setItem(storageKey(orientation), JSON.stringify(layout));
}

export function resetGamepadLayout(orientation: LayoutOrientation = layoutOrientation()): GamepadLayout {
  const next = defaultGamepadLayout(orientation);
  saveGamepadLayout(next, orientation);
  return next;
}

/** Keep d-pad, face buttons, and sticks circular, and fully on the board. */
export function fitGamepadPose(
  id: GamepadWidgetId,
  pose: WidgetPose,
  boardW: number,
  boardH: number,
): WidgetPose {
  if (!SQUARE_WIDGETS.has(id) || boardW < 8 || boardH < 8) return pose;
  let w = pose.w;
  let h = (w * boardW) / boardH;
  const maxH = Math.max(8, 100 - pose.y);
  const maxW = Math.max(8, 100 - pose.x);
  if (h > maxH) {
    h = maxH;
    w = (h * boardH) / boardW;
  }
  if (w > maxW) {
    w = maxW;
    h = (w * boardW) / boardH;
  }
  return { ...pose, w: Math.max(8, w), h: Math.max(8, h) };
}

/** Width percent that keeps a square widget circular for a given height percent. */
export function squareWidthFromHeight(h: number, boardW: number, boardH: number): number {
  if (boardW < 8) return h;
  return (h * boardH) / boardW;
}
