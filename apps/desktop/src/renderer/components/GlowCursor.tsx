import { useEffect, useRef, useState } from "react";
import { CyberScannerCursor } from "./CyberScannerCursor";

export function GlowCursor() {
  const [hovering, setHovering] = useState(false);
  const [pos, setPos] = useState({ x: -80, y: -80 });
  const frame = useRef(0);
  const next = useRef({ x: -80, y: -80 });
  const reduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (reduced) {
      document.documentElement.classList.add("native-cursor");
      return () => document.documentElement.classList.remove("native-cursor");
    }

    document.documentElement.classList.add("dock-cursor");

    const onMove = (event: PointerEvent) => {
      next.current = { x: event.clientX, y: event.clientY };
      const target = event.target as HTMLElement | null;
      setHovering(Boolean(target?.closest("button, input, a, .code-hero")));
      if (!frame.current) {
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          setPos(next.current);
        });
      }
    };

    window.addEventListener("pointermove", onMove);
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame.current) cancelAnimationFrame(frame.current);
      document.documentElement.classList.remove("dock-cursor");
    };
  }, [reduced]);

  if (reduced) return null;

  return <CyberScannerCursor x={pos.x} y={pos.y} isHovering={hovering} />;
}
