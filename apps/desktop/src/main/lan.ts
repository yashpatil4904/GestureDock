import os from "node:os";

/** Prefer a private IPv4 address suitable for same-Wi‑Fi phone pairing. */
export function getLanIPv4(): string {
  const nets = os.networkInterfaces();
  const candidates: string[] = [];

  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      candidates.push(entry.address);
    }
  }

  const preferred =
    candidates.find((ip) => ip.startsWith("192.168.")) ??
    candidates.find((ip) => ip.startsWith("10.")) ??
    candidates.find((ip) => /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip));

  return preferred ?? candidates[0] ?? "127.0.0.1";
}
