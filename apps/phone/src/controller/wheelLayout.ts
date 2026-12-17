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

const STORAGE_KEY = "gesturedock.wheelLayout.v1";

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

export function loadWheelLayout(): WheelLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WHEEL_LAYOUT };
    const parsed = JSON.parse(raw) as Partial<WheelLayout>;
    return { ...DEFAULT_WHEEL_LAYOUT, ...parsed };
  } catch {
    return { ...DEFAULT_WHEEL_LAYOUT };
  }
}

export function saveWheelLayout(layout: WheelLayout): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
}

export function resetWheelLayout(): WheelLayout {
  const next = { ...DEFAULT_WHEEL_LAYOUT };
  saveWheelLayout(next);
  return next;
}
