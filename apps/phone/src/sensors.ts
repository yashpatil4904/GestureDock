export interface AbsoluteOrientation {
  alpha: number;
  beta: number;
  gamma: number;
}

export type OrientationPermission =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported"
  | "insecure";

declare global {
  interface DeviceOrientationEvent {
    requestPermission?: () => Promise<"granted" | "denied">;
  }

  interface DeviceMotionEvent {
    requestPermission?: () => Promise<"granted" | "denied">;
  }
}

export function isSensorSecureContext(): boolean {
  return window.isSecureContext === true;
}

export async function requestOrientationPermission(): Promise<OrientationPermission> {
  if (!isSensorSecureContext()) {
    return "insecure";
  }

  const DOE = DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<"granted" | "denied">;
  };
  const DME = DeviceMotionEvent as unknown as {
    requestPermission?: () => Promise<"granted" | "denied">;
  };

  // iOS may gate both APIs behind a user-gesture permission prompt.
  if (typeof DME.requestPermission === "function") {
    try {
      await DME.requestPermission();
    } catch {
      // Orientation can still work if motion permission is denied.
    }
  }

  if (typeof DOE.requestPermission === "function") {
    try {
      const result = await DOE.requestPermission();
      return result === "granted" ? "granted" : "denied";
    } catch {
      return "denied";
    }
  }

  if (typeof window.DeviceOrientationEvent === "undefined") {
    return "unsupported";
  }

  return "granted";
}

export function subscribeOrientation(
  onSample: (sample: AbsoluteOrientation) => void,
): () => void {
  const handler = (event: DeviceOrientationEvent) => {
    if (event.alpha == null || event.beta == null || event.gamma == null) return;
    onSample({
      alpha: event.alpha,
      beta: event.beta,
      gamma: event.gamma,
    });
  };

  window.addEventListener("deviceorientation", handler, true);
  return () => window.removeEventListener("deviceorientation", handler, true);
}
