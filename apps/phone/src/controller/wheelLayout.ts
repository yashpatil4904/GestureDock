export type WheelWidgetId =
  | "edit"
  | "reset"
  | "brake"
  | "gas"
  | "steer"
  | "handbrake"
  | "nitro"
  | "angle";

export type WidgetPose = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type WheelLayout = Record<WheelWidgetId, WidgetPose>;
export type LayoutOrientation = "portrait" | "landscape";

const LANDSCAPE_KEY = "gesturedock.wheelLayout.v1";
const PORTRAIT_KEY = "gesturedock.wheelLayout.portrait.v1";

export const DEFAULT_WHEEL_LAYOUT: WheelLayout = {
  edit: { x: 42, y: 2, w: 16, h: 9 },
  reset: { x: 60, y: 2, w: 12, h: 9 },
  angle: { x: 38, y: 12, w: 24, h: 6 },
  brake: { x: 2, y: 14, w: 14, h: 72 },
  gas: { x: 84, y: 14, w: 14, h: 72 },
  steer: { x: 28, y: 18, w: 44, h: 58 },
  handbrake: { x: 28, y: 80, w: 20, h: 14 },
  nitro: { x: 52, y: 80, w: 20, h: 14 },
};

export const PORTRAIT_WHEEL_LAYOUT: WheelLayout = {
  edit: { x: 26, y: 2, w: 48, h: 7 },
  reset: { x: 34, y: 10, w: 32, h: 6 },
  angle: { x: 28, y: 17, w: 44, h: 5 },
  brake: { x: 3, y: 24, w: 18, h: 50 },
  gas: { x: 79, y: 24, w: 18, h: 50 },
  steer: { x: 23, y: 26, w: 54, h: 36 },
  handbrake: { x: 6, y: 78, w: 42, h: 12 },
  nitro: { x: 52, y: 78, w: 42, h: 12 },
};

export function layoutOrientation(width = window.innerWidth, height = window.innerHeight): LayoutOrientation {
  return height >= width ? "portrait" : "landscape";
}

function storageKey(orientation: LayoutOrientation): string {
  return orientation === "portrait" ? PORTRAIT_KEY : LANDSCAPE_KEY;
}

export function defaultWheelLayout(orientation: LayoutOrientation): WheelLayout {
  return orientation === "portrait" ? { ...PORTRAIT_WHEEL_LAYOUT } : { ...DEFAULT_WHEEL_LAYOUT };
}

export function loadWheelLayout(orientation: LayoutOrientation = layoutOrientation()): WheelLayout {
  const fallback = defaultWheelLayout(orientation);
  try {
    const raw = localStorage.getItem(storageKey(orientation));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<WheelLayout>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function saveWheelLayout(
  layout: WheelLayout,
  orientation: LayoutOrientation = layoutOrientation(),
): void {
  localStorage.setItem(storageKey(orientation), JSON.stringify(layout));
}

export function resetWheelLayout(orientation: LayoutOrientation = layoutOrientation()): WheelLayout {
  const next = defaultWheelLayout(orientation);
  saveWheelLayout(next, orientation);
  return next;
}
