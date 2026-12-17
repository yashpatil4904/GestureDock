/**
 * Lock / unlock screen orientation for Tilt (gyro) mode only.
 * Other modes stay free to rotate with the device.
 *
 * Note: iOS Safari / Home Screen often ignores orientation.lock().
 * TiltLandscapeShell provides a CSS counter-rotation fallback.
 */

type OrientationLockType =
  | "any"
  | "natural"
  | "landscape"
  | "portrait"
  | "portrait-primary"
  | "portrait-secondary"
  | "landscape-primary"
  | "landscape-secondary";

type ScreenOrientationWithLock = ScreenOrientation & {
  lock?: (orientation: OrientationLockType) => Promise<void>;
  unlock?: () => void;
};

function getOrientation(): ScreenOrientationWithLock | null {
  if (typeof screen === "undefined" || !screen.orientation) return null;
  return screen.orientation as ScreenOrientationWithLock;
}

export function screenOrientationAngle(): number {
  const orient = getOrientation();
  if (orient && typeof orient.angle === "number") {
    return orient.angle;
  }
  const legacy = (window as Window & { orientation?: number }).orientation;
  if (typeof legacy === "number") return legacy;
  return 0;
}

/** True when the browser viewport is taller than wide (iOS flipped mid-tilt). */
export function isPortraitViewport(): boolean {
  const w = window.visualViewport?.width ?? window.innerWidth;
  const h = window.visualViewport?.height ?? window.innerHeight;
  return h > w;
}

/**
 * Angle to use for gyro axis remap while Tilt mode is active.
 * If iOS flipped to portrait, keep treating controls as landscape.
 */
export function tiltControlAngle(): number {
  if (isPortraitViewport()) {
    const a = screenOrientationAngle();
    if (a === 270 || a === -90) return 270;
    return 90;
  }
  return screenOrientationAngle();
}

export async function lockLandscapeForTilt(): Promise<boolean> {
  const orient = getOrientation();
  if (!orient || typeof orient.lock !== "function") {
    return false;
  }

  try {
    await orient.lock("landscape");
    return true;
  } catch {
    //
  }
  try {
    await orient.lock("landscape-primary");
    return true;
  } catch {
    //
  }
  try {
    await orient.lock("landscape-secondary");
    return true;
  } catch {
    return false;
  }
}

export async function unlockOrientation(): Promise<void> {
  try {
    getOrientation()?.unlock?.();
  } catch {
    // ignore
  }
}

/**
 * Relative β/γ → steer + tip for the current screen angle.
 * Landscape hold + tilt to turn uses β as steer.
 */
export function gyroAxesForScreen(
  relBeta: number,
  relGamma: number,
  angleDeg = tiltControlAngle(),
): { steer: number; tip: number } {
  const a = (((Math.round(angleDeg / 90) * 90) % 360) + 360) % 360;
  const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  switch (a) {
    case 90:
      return {
        steer: clampN(relBeta, -45, 45) / 45,
        tip: clampN(-relGamma, -35, 35) / 35,
      };
    case 270:
      return {
        steer: clampN(-relBeta, -45, 45) / 45,
        tip: clampN(relGamma, -35, 35) / 35,
      };
    case 180:
      return {
        steer: clampN(-relGamma, -45, 45) / 45,
        tip: clampN(-relBeta, -35, 35) / 35,
      };
    default:
      return {
        steer: clampN(relGamma, -45, 45) / 45,
        tip: clampN(relBeta, -35, 35) / 35,
      };
  }
}
