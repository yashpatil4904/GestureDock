export type GyroWidgetId =
  | "edit"
  | "reset"
  | "brake"
  | "gas"
  | "visual"
  | "handbrake"
  | "nitro"
  | "zero";

export type WidgetPose = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type GyroLayout = Record<GyroWidgetId, WidgetPose>;

const STORAGE_KEY = "gesturedock.gyroLayout.v2";

/** Landscape gyro board: big pedals, a compact tilt gauge, and thumb buttons. */
export const DEFAULT_GYRO_LAYOUT: GyroLayout = {
  edit: { x: 1.5, y: 1.5, w: 12, h: 11 },
  reset: { x: 14.5, y: 2, w: 10, h: 10 },
  zero: { x: 43.5, y: 1.5, w: 13, h: 13 },
  brake: { x: 1.5, y: 18, w: 17, h: 79 },
  gas: { x: 81.5, y: 18, w: 17, h: 79 },
  visual: { x: 36.5, y: 20, w: 27, h: 36 },
  handbrake: { x: 21, y: 60, w: 27, h: 36 },
  nitro: { x: 52, y: 60, w: 27, h: 36 },
};

export function loadGyroLayout(): GyroLayout {
  const fallback = { ...DEFAULT_GYRO_LAYOUT };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GyroLayout>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function saveGyroLayout(layout: GyroLayout): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
}

export function resetGyroLayout(): GyroLayout {
  const next = { ...DEFAULT_GYRO_LAYOUT };
  saveGyroLayout(next);
  return next;
}

/** Map a screen pointer into the gyro board, including the portrait tilt rotation. */
export function clientToBoard(
  board: HTMLElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const shell = board.closest(".tilt-visual-lock") as HTMLElement | null;
  if (!shell || shell.dataset.portrait !== "1") {
    const rect = board.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  const shellRect = shell.getBoundingClientRect();
  const local = shellLocalPoint(shell, shellRect, clientX, clientY);
  const boardOffset = offsetWithin(board, shell);
  return { x: local.x - boardOffset.x, y: local.y - boardOffset.y };
}

function shellLocalPoint(
  shell: HTMLElement,
  shellRect: DOMRect,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const transform = shell.style.transform || "";
  const sx = clientX - shellRect.left;
  const sy = clientY - shellRect.top;
  // After a 90° lock, the on-screen box is the swapped stage size.
  if (transform.includes("rotate(-90deg)")) {
    return { x: shell.clientWidth - sy, y: sx };
  }
  return { x: sy, y: shell.clientHeight - sx };
}

function offsetWithin(node: HTMLElement, ancestor: HTMLElement): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let current: HTMLElement | null = node;
  while (current && current !== ancestor) {
    x += current.offsetLeft;
    y += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return { x, y };
}
