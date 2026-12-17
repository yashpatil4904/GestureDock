import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

interface TiltLandscapeShellProps {
  active: boolean;
  children: ReactNode;
}

type LockLayout = {
  portrait: boolean;
  rotate: 90 | -90;
  /** CSS pixel size of the landscape stage */
  stageW: number;
  stageH: number;
};

/**
 * iOS (even Home Screen) often ignores screen.orientation.lock().
 * When Tilt mode is on and the browser flips to portrait mid-tilt, we
 * counter-rotate the UI so the layout stays landscape-only for this mode.
 */
export function TiltLandscapeShell({ active, children }: TiltLandscapeShellProps) {
  const [layout, setLayout] = useState<LockLayout>(() => measure());

  useEffect(() => {
    if (!active) return;

    const sync = () => setLayout(measure());
    sync();

    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);

    const t1 = window.setTimeout(sync, 50);
    const t2 = window.setTimeout(sync, 350);

    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [active]);

  if (!active) {
    return <>{children}</>;
  }

  const style: CSSProperties = !layout.portrait
    ? {
        position: "fixed",
        inset: 0,
        zIndex: 40,
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background: "#050b14",
      }
    : layout.rotate === 90
      ? {
          position: "fixed",
          zIndex: 40,
          top: 0,
          left: 0,
          width: layout.stageW,
          height: layout.stageH,
          transform: "rotate(90deg) translateY(-100%)",
          transformOrigin: "top left",
          overflow: "hidden",
          background: "#050b14",
        }
      : {
          position: "fixed",
          zIndex: 40,
          top: 0,
          left: "100%",
          width: layout.stageW,
          height: layout.stageH,
          transform: "rotate(-90deg)",
          transformOrigin: "top left",
          overflow: "hidden",
          background: "#050b14",
        };

  return (
    <div className="tilt-visual-lock" style={style} data-portrait={layout.portrait ? "1" : "0"}>
      {children}
    </div>
  );
}

function measure(): LockLayout {
  const w = window.visualViewport?.width ?? window.innerWidth;
  const h = window.visualViewport?.height ?? window.innerHeight;
  const portrait = h > w + 2;

  const angle =
    typeof screen !== "undefined" && screen.orientation
      ? screen.orientation.angle
      : ((window as Window & { orientation?: number }).orientation ?? 0);

  const rotate: 90 | -90 = angle === 270 || angle === -90 ? -90 : 90;

  if (!portrait) {
    return { portrait: false, rotate, stageW: w, stageH: h };
  }

  // After 90° CSS rotate, width/height swap to fill the physical screen
  return {
    portrait: true,
    rotate,
    stageW: h,
    stageH: w,
  };
}
