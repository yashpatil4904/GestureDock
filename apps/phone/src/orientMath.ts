/** Unit quaternion (w, x, y, z). */
export type Quat = { w: number; x: number; y: number; z: number };

const IDENTITY: Quat = { w: 1, x: 0, y: 0, z: 0 };

/**
 * DeviceOrientation α/β/γ (degrees) → quaternion.
 * Uses the Three.js / W3C YXZ convention with negated gamma so the
 * phone body frame is continuous (no Euler flips at the XY/YZ/XZ planes).
 */
export function deviceOrientationToQuat(alpha: number, beta: number, gamma: number): Quat {
  const x = (beta * Math.PI) / 180;
  const y = (alpha * Math.PI) / 180;
  const z = (-gamma * Math.PI) / 180;

  const c1 = Math.cos(x / 2);
  const c2 = Math.cos(y / 2);
  const c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2);
  const s2 = Math.sin(y / 2);
  const s3 = Math.sin(z / 2);

  // Euler order YXZ
  return normalize({
    w: c1 * c2 * c3 + s1 * s2 * s3,
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3,
  });
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

export function quatConjugate(q: Quat): Quat {
  return { w: q.w, x: -q.x, y: -q.y, z: -q.z };
}

export function normalize(q: Quat): Quat {
  const n = Math.hypot(q.w, q.x, q.y, q.z) || 1;
  return { w: q.w / n, x: q.x / n, y: q.y / n, z: q.z / n };
}

/** Rotation from calibrate pose → current pose (continuous, no gimbal flips). */
export function relativeQuat(current: Quat, zero: Quat): Quat {
  return normalize(quatMultiply(quatConjugate(zero), current));
}

/**
 * Device YXZ relative quat → object frame matching tip→X, tilt→Y, twist→Z.
 * Near identity: device (qx,qy,qz) ≈ (β, α, −γ)/2 → object (β, γ, α)/2 via (x, −z, y).
 */
export function deviceRelToObjectQuat(deviceRel: Quat): Quat {
  return normalize({
    w: deviceRel.w,
    x: deviceRel.x,
    y: -deviceRel.z,
    z: deviceRel.y,
  });
}

/** Continuous phone→object rotation relative to calibrate pose. */
export function objectOrientQuat(
  alpha: number,
  beta: number,
  gamma: number,
  zero: Quat,
): Quat {
  const current = deviceOrientationToQuat(alpha, beta, gamma);
  return deviceRelToObjectQuat(relativeQuat(current, zero));
}

/** Keep quaternion in the same hemisphere as `prev` (avoids w sign flips). */
export function matchQuatHemisphere(q: Quat, prev: Quat | null): Quat {
  if (!prev) return q;
  const dot = q.w * prev.w + q.x * prev.x + q.y * prev.y + q.z * prev.z;
  return dot < 0 ? { w: -q.w, x: -q.x, y: -q.y, z: -q.z } : q;
}

/** Keep relative α/β/γ continuous vs the previous sample (avoids ±360 snaps). */
export function unwrapRelative(
  raw: { alpha: number; beta: number; gamma: number },
  prev: { alpha: number; beta: number; gamma: number } | null,
): { alpha: number; beta: number; gamma: number } {
  if (!prev) return raw;
  return {
    alpha: prev.alpha + shortestAngle(raw.alpha - prev.alpha),
    beta: prev.beta + shortestAngle(raw.beta - prev.beta),
    gamma: prev.gamma + shortestAngle(raw.gamma - prev.gamma),
  };
}

export function shortestAngle(delta: number): number {
  let d = delta;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/** Relative quat → XYZ Euler degrees for UI readout only. */
export function quatToEulerDeg(q: Quat): { x: number; y: number; z: number } {
  const sinr = 2 * (q.w * q.x + q.y * q.z);
  const cosr = 1 - 2 * (q.x * q.x + q.y * q.y);
  const x = Math.atan2(sinr, cosr);

  const sinp = 2 * (q.w * q.y - q.z * q.x);
  const y = Math.abs(sinp) >= 1 ? (Math.sign(sinp) * Math.PI) / 2 : Math.asin(sinp);

  const siny = 2 * (q.w * q.z + q.x * q.y);
  const cosy = 1 - 2 * (q.y * q.y + q.z * q.z);
  const z = Math.atan2(siny, cosy);

  const rad = 180 / Math.PI;
  return { x: x * rad, y: y * rad, z: z * rad };
}

export function identityQuat(): Quat {
  return { ...IDENTITY };
}
