import { useEffect, useRef, useState } from "react";
import {
  getProfile,
  mapMotion,
  smoothValue,
  type MotionMessage,
} from "@gesturedock/protocol";

const SMOOTH = 0.4;

export function useMotionMapped(profileId: string) {
  const [mapped, setMapped] = useState<Record<string, number>>({});
  const [raw, setRaw] = useState<MotionMessage | null>(null);
  const smoothed = useRef<Record<string, number>>({});

  useEffect(() => {
    smoothed.current = {};
    setMapped({});
  }, [profileId]);

  useEffect(() => {
    return window.gesturedock.onMotion((motion) => {
      setRaw(motion);
      const profile = getProfile(profileId);
      if (!profile) return;

      const next = mapMotion(motion, profile);
      const blended: Record<string, number> = {};
      for (const [key, value] of Object.entries(next)) {
        const prev = smoothed.current[key] ?? value;
        blended[key] = smoothValue(prev, value, SMOOTH);
      }
      smoothed.current = blended;
      setMapped(blended);
    });
  }, [profileId]);

  return { mapped, raw };
}
