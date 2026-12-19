import { useCallback, useEffect, useRef, useState } from "react";
import type { PadButtons } from "@gesturedock/protocol";
import { HoldButton } from "./HoldButton";
import {
  type LayoutOrientation,
  type WheelLayout,
  type WheelWidgetId,
  layoutOrientation,
  loadWheelLayout,
  resetWheelLayout,
  saveWheelLayout,
} from "./wheelLayout";

interface WheelModeProps {
  leftTrigger: number;
  rightTrigger: number;
  buttons: PadButtons;
  onWheel: (value: number) => void;
  onTrigger: (side: "left" | "right", value: number) => void;
  onButton: (key: keyof PadButtons, down: boolean) => void;
}

function steerCurve(x: number): number {
  const s = Math.sign(x);
  const a = Math.min(1, Math.abs(x));
  return s * Math.pow(a, 1.2);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function WheelMode({
  leftTrigger,
  rightTrigger,
  buttons,
  onWheel,
  onTrigger,
  onButton,
}: WheelModeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [orientation, setOrientation] = useState<LayoutOrientation>(() => layoutOrientation());
  const [layout, setLayout] = useState<WheelLayout>(() => loadWheelLayout(layoutOrientation()));
  const [editing, setEditing] = useState(false);
  const orientationRef = useRef(orientation);
  orientationRef.current = orientation;
  const [display, setDisplay] = useState(0);

  const dragging = useRef(false);
  const startX = useRef(0);
  const startSteer = useRef(0);
  const targetRef = useRef(0);
  const valueRef = useRef(0);
  const onWheelRef = useRef(onWheel);
  const wheelEl = useRef<HTMLDivElement>(null);
  const rafRef = useRef(0);
  const lastUiAt = useRef(0);

  const editDrag = useRef<{
    id: WheelWidgetId;
    mode: "move" | "resize";
    ox: number;
    oy: number;
    ow: number;
    oh: number;
    startX: number;
    startY: number;
  } | null>(null);

  onWheelRef.current = onWheel;

  useEffect(() => {
    const sync = () => {
      const next = layoutOrientation();
      setOrientation((prev) => {
        if (prev === next) return prev;
        setLayout(loadWheelLayout(next));
        return next;
      });
    };
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  useEffect(() => {
    const tick = (now: number) => {
      if (editing) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      const target = dragging.current ? targetRef.current : 0;
      const rate = dragging.current ? 0.55 : 0.16;
      const cur = valueRef.current;
      let next = cur + (target - cur) * rate;
      if (!dragging.current && Math.abs(next) < 0.003) next = 0;
      valueRef.current = next;
      const curved = steerCurve(next);
      onWheelRef.current(curved);
      if (now - lastUiAt.current > 32 || next === 0) {
        lastUiAt.current = now;
        setDisplay(curved);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [editing]);

  const updatePose = useCallback((id: WheelWidgetId, patch: Partial<WheelLayout[WheelWidgetId]>) => {
    setLayout((prev) => {
      const cur = prev[id];
      const w = clamp(patch.w ?? cur.w, 8, 70);
      const h = clamp(patch.h ?? cur.h, 8, 85);
      const next = {
        ...prev,
        [id]: {
          x: clamp(patch.x ?? cur.x, 0, 100 - w),
          y: clamp(patch.y ?? cur.y, 0, 100 - h),
          w,
          h,
        },
      };
      saveWheelLayout(next, orientationRef.current);
      return next;
    });
  }, []);

  const onEditPointerDown = (
    id: WheelWidgetId,
    mode: "move" | "resize",
    e: React.PointerEvent,
  ) => {
    if (!editing) return;
    if (id === "edit" || id === "reset") return;
    e.preventDefault();
    e.stopPropagation();
    const pose = layout[id];
    editDrag.current = {
      id,
      mode,
      ox: pose.x,
      oy: pose.y,
      ow: pose.w,
      oh: pose.h,
      startX: e.clientX,
      startY: e.clientY,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* Window listeners keep the drag alive if capture is unavailable. */
    }
  };

  const editingWheelRef = useRef(editing);
  editingWheelRef.current = editing;

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = editDrag.current;
      const root = rootRef.current;
      if (!editingWheelRef.current || !drag || !root) return;
      const rect = root.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) return;
      const dx = ((e.clientX - drag.startX) / rect.width) * 100;
      const dy = ((e.clientY - drag.startY) / rect.height) * 100;
      if (drag.mode === "move") {
        updatePose(drag.id, { x: drag.ox + dx, y: drag.oy + dy });
      } else {
        updatePose(drag.id, { w: drag.ow + dx, h: drag.oh + dy });
      }
    };
    const onUp = () => {
      editDrag.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [updatePose]);

  const styleFor = (id: WheelWidgetId): React.CSSProperties => {
    const p = layout[id];
    return {
      left: `${p.x}%`,
      top: `${p.y}%`,
      width: `${p.w}%`,
      height: `${p.h}%`,
    };
  };

  const bumpSize = (id: WheelWidgetId, delta: number) => {
    const p = layout[id];
    updatePose(id, { w: p.w + delta, h: p.h + delta });
  };

  const deg = display * 120;

  return (
    <div
      ref={rootRef}
      className={`mode-wheel-board ${editing ? "is-editing" : ""}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="gpw gpw-edit" style={styleFor("edit")}>
        <button
          type="button"
          className={`gpb-chrome gpb-edit ${editing ? "on" : ""}`}
          onClick={() => {
            dragging.current = false;
            targetRef.current = 0;
            onWheel(0);
            setEditing((v) => !v);
          }}
        >
          {editing ? "Done" : "Edit Layout"}
        </button>
      </div>

      <div className="gpw gpw-reset" style={styleFor("reset")}>
        <button
          type="button"
          className="gpb-chrome gpb-reset"
          onClick={() => setLayout(resetWheelLayout(orientation))}
        >
          Reset
        </button>
      </div>

      <div className="gpw wheel-w-angle" style={styleFor("angle")}>
        <div className="wheel-angle">
          {display === 0 ? "CENTER" : `${display > 0 ? "+" : ""}${(display * 100).toFixed(0)}%`}
        </div>
      </div>

      <div
        className="gpw wheel-w-pedal"
        style={styleFor("brake")}
        onPointerDown={(e) => onEditPointerDown("brake", "move", e)}
      >
        {editing ? (
          <EditChrome label="BRAKE" onGrow={() => bumpSize("brake", 3)} onShrink={() => bumpSize("brake", -3)} />
        ) : (
          <FullPedal
            className="pedal brake"
            label="BRAKE"
            active={leftTrigger > 0.5}
            onChange={(d) => onTrigger("left", d ? 1 : 0)}
          />
        )}
        {editing ? (
          <span
            className="wheel-resize-handle"
            onPointerDown={(e) => onEditPointerDown("brake", "resize", e)}
          />
        ) : null}
      </div>

      <div
        className="gpw wheel-w-pedal"
        style={styleFor("gas")}
        onPointerDown={(e) => onEditPointerDown("gas", "move", e)}
      >
        {editing ? (
          <EditChrome label="GAS" onGrow={() => bumpSize("gas", 3)} onShrink={() => bumpSize("gas", -3)} />
        ) : (
          <FullPedal
            className="pedal gas"
            label="GAS"
            active={rightTrigger > 0.5}
            onChange={(d) => onTrigger("right", d ? 1 : 0)}
          />
        )}
        {editing ? (
          <span
            className="wheel-resize-handle"
            onPointerDown={(e) => onEditPointerDown("gas", "resize", e)}
          />
        ) : null}
      </div>

      <div
        className="gpw wheel-w-steer"
        style={styleFor("steer")}
        onPointerDown={(e) => onEditPointerDown("steer", "move", e)}
      >
        {editing ? (
          <EditChrome label="STEER" onGrow={() => bumpSize("steer", 3)} onShrink={() => bumpSize("steer", -3)} />
        ) : (
          <div
            ref={wheelEl}
            className="steering-wheel"
            style={{ transform: `rotate(${deg}deg)` }}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragging.current = true;
              startX.current = e.clientX;
              startSteer.current = valueRef.current;
              targetRef.current = valueRef.current;
              window.getSelection()?.removeAllRanges();
              e.currentTarget.setPointerCapture(e.pointerId);
              e.currentTarget.classList.add("is-held");
            }}
            onPointerMove={(e) => {
              if (!dragging.current) return;
              const width = wheelEl.current?.clientWidth ?? 200;
              const delta = (e.clientX - startX.current) / (width * 0.5);
              targetRef.current = Math.max(-1, Math.min(1, startSteer.current + delta));
            }}
            onPointerUp={(e) => {
              dragging.current = false;
              targetRef.current = 0;
              e.currentTarget.classList.remove("is-held");
            }}
            onPointerCancel={(e) => {
              dragging.current = false;
              targetRef.current = 0;
              e.currentTarget.classList.remove("is-held");
            }}
            onLostPointerCapture={() => {
              dragging.current = false;
              targetRef.current = 0;
            }}
          >
            <div className="wheel-rim">
              <span className="wheel-hub" />
              <span className="wheel-spoke s1" />
              <span className="wheel-spoke s2" />
              <span className="wheel-spoke s3" />
              <span className="wheel-mark left" />
              <span className="wheel-mark right" />
            </div>
          </div>
        )}
        {editing ? (
          <span
            className="wheel-resize-handle"
            onPointerDown={(e) => onEditPointerDown("steer", "resize", e)}
          />
        ) : null}
      </div>

      <div
        className="gpw"
        style={styleFor("handbrake")}
        onPointerDown={(e) => onEditPointerDown("handbrake", "move", e)}
      >
        {editing ? (
          <EditChrome
            label="HANDBRAKE"
            onGrow={() => bumpSize("handbrake", 2)}
            onShrink={() => bumpSize("handbrake", -2)}
          />
        ) : (
          <HoldButton
            className="wheel-handbrake"
            label="HANDBRAKE"
            active={buttons.a}
            onChange={(d) => onButton("a", d)}
          />
        )}
        {editing ? (
          <span
            className="wheel-resize-handle"
            onPointerDown={(e) => onEditPointerDown("handbrake", "resize", e)}
          />
        ) : null}
      </div>

      <div
        className="gpw"
        style={styleFor("nitro")}
        onPointerDown={(e) => onEditPointerDown("nitro", "move", e)}
      >
        {editing ? (
          <EditChrome label="NITRO" onGrow={() => bumpSize("nitro", 2)} onShrink={() => bumpSize("nitro", -2)} />
        ) : (
          <HoldButton
            className="wheel-nitro"
            label="NITRO"
            active={buttons.b}
            onChange={(d) => onButton("b", d)}
          />
        )}
        {editing ? (
          <span
            className="wheel-resize-handle"
            onPointerDown={(e) => onEditPointerDown("nitro", "resize", e)}
          />
        ) : null}
      </div>

      {editing ? (
        <div className="gpb-edit-bar">
          <p>Drag to move · corner to resize · +/− · Done</p>
        </div>
      ) : null}
    </div>
  );
}

function EditChrome({
  label,
  onGrow,
  onShrink,
}: {
  label: string;
  onGrow: () => void;
  onShrink: () => void;
}) {
  return (
    <div className="wheel-edit-ghost">
      <span>{label}</span>
      <div className="wheel-size-btns">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onShrink(); }}
        >
          −
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onGrow(); }}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** Full digital pedal — any press = 1.0 */
function FullPedal({
  className,
  label,
  active,
  onChange,
}: {
  className: string;
  label: string;
  active: boolean;
  onChange: (down: boolean) => void;
}) {
  return (
    <button
      type="button"
      className={`hold-btn ${className} ${active ? "active" : ""}`}
      aria-label={label}
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        window.getSelection()?.removeAllRanges();
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        onChange(false);
      }}
      onPointerCancel={() => onChange(false)}
      onLostPointerCapture={() => onChange(false)}
    >
      <span className="hold-btn-label pedal-label" aria-hidden>
        {label}
      </span>
      <i className="pedal-fill" style={{ height: active ? "100%" : "0%" }} aria-hidden />
    </button>
  );
}
