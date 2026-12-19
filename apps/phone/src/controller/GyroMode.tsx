import { useCallback, useEffect, useRef, useState } from "react";
import type { PadButtons } from "@gesturedock/protocol";
import { HoldButton } from "./HoldButton";
import {
  type GyroLayout,
  type GyroWidgetId,
  clientToBoard,
  loadGyroLayout,
  resetGyroLayout,
  saveGyroLayout,
} from "./gyroLayout";

interface GyroModeProps {
  angles: { alpha: number; beta: number; gamma: number };
  steer: number;
  lookX: number;
  lookY: number;
  buttons: PadButtons;
  leftTrigger: number;
  rightTrigger: number;
  onButton: (key: keyof PadButtons, down: boolean) => void;
  onTrigger: (side: "left" | "right", value: number) => void;
  onCalibrate: () => void;
}

type DragState = {
  id: GyroWidgetId;
  mode: "move" | "resize";
  ox: number;
  oy: number;
  ow: number;
  oh: number;
  startX: number;
  startY: number;
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function GyroMode({
  steer,
  lookX,
  lookY,
  buttons,
  leftTrigger,
  rightTrigger,
  onButton,
  onTrigger,
  onCalibrate,
}: GyroModeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<GyroLayout>(() => loadGyroLayout());
  const [editing, setEditing] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const updatePose = useCallback((id: GyroWidgetId, patch: Partial<GyroLayout[GyroWidgetId]>) => {
    setLayout((prev) => {
      const cur = prev[id];
      const w = clamp(patch.w ?? cur.w, 8, 96);
      const h = clamp(patch.h ?? cur.h, 8, 96);
      const next = {
        ...prev,
        [id]: {
          x: clamp(patch.x ?? cur.x, 0, 100 - w),
          y: clamp(patch.y ?? cur.y, 0, 100 - h),
          w,
          h,
        },
      };
      saveGyroLayout(next);
      return next;
    });
  }, []);

  const beginDrag = (id: GyroWidgetId, mode: "move" | "resize", e: React.PointerEvent) => {
    if (!editingRef.current) return;
    if (id === "edit" || id === "reset") return;
    e.preventDefault();
    e.stopPropagation();
    const pose = layout[id];
    dragRef.current = {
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

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const root = rootRef.current;
      if (!editingRef.current || !drag || !root) return;
      if (root.clientWidth < 8 || root.clientHeight < 8) return;
      const start = clientToBoard(root, drag.startX, drag.startY);
      const now = clientToBoard(root, e.clientX, e.clientY);
      const dx = ((now.x - start.x) / root.clientWidth) * 100;
      const dy = ((now.y - start.y) / root.clientHeight) * 100;
      if (drag.mode === "move") {
        updatePose(drag.id, { x: drag.ox + dx, y: drag.oy + dy });
      } else {
        updatePose(drag.id, { w: drag.ow + dx, h: drag.oh + dy });
      }
    };
    const onUp = () => {
      dragRef.current = null;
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

  const styleFor = (id: GyroWidgetId): React.CSSProperties => {
    const p = layout[id];
    return {
      left: `${p.x}%`,
      top: `${p.y}%`,
      width: `${p.w}%`,
      height: `${p.h}%`,
    };
  };

  const widgetDrag = (id: GyroWidgetId) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest(".gpw-resize")) return;
      beginDrag(id, "move", e);
    },
  });

  const resizeHandle = (id: GyroWidgetId) =>
    editing ? (
      <span className="gpw-resize" onPointerDown={(e) => beginDrag(id, "resize", e)} />
    ) : null;

  return (
    <div
      ref={rootRef}
      className={`mode-gyro-board ${editing ? "is-editing" : ""}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="gpw gpw-edit" style={styleFor("edit")}>
        <button
          type="button"
          className={`gpb-chrome gpb-edit ${editing ? "on" : ""}`}
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? "Done" : "Edit"}
        </button>
      </div>

      <div className="gpw gpw-reset" style={styleFor("reset")}>
        <button
          type="button"
          className="gpb-chrome gpb-reset"
          onClick={() => setLayout(resetGyroLayout())}
        >
          Reset
        </button>
      </div>

      <div className="gpw gyro-w-pedal" style={styleFor("brake")} {...widgetDrag("brake")}>
        <FullPedal
          className="pedal brake"
          label="BRAKE"
          active={!editing && leftTrigger > 0.5}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onTrigger("left", d ? 1 : 0);
          }}
        />
        {resizeHandle("brake")}
      </div>

      <div className="gpw gyro-w-visual" style={styleFor("visual")} {...widgetDrag("visual")}>
        <div className="gyro-visual">
          <div className="gyro-dial" aria-hidden>
            <div className="horizon" style={{ transform: `rotate(${-steer * 42}deg)` }}>
              <div className="horizon-line" />
              <div
                className="look-dot"
                style={{
                  transform: `translate(${lookX * 40}%, ${-lookY * 40}%)`,
                }}
              />
            </div>
          </div>
          <div className="gyro-steer" aria-hidden>
            <span>L</span>
            <div className="gyro-steer-track">
              <i style={{ left: `${50 + clamp(steer, -1, 1) * 46}%` }} />
            </div>
            <span>R</span>
          </div>
          <div className="gyro-readout">STEER {(steer * 100).toFixed(0)}%</div>
        </div>
        {resizeHandle("visual")}
      </div>

      <div className="gpw gyro-w-pedal" style={styleFor("gas")} {...widgetDrag("gas")}>
        <FullPedal
          className="pedal gas"
          label="GAS"
          active={!editing && rightTrigger > 0.5}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onTrigger("right", d ? 1 : 0);
          }}
        />
        {resizeHandle("gas")}
      </div>

      <div className="gpw" style={styleFor("handbrake")} {...widgetDrag("handbrake")}>
        <HoldButton
          className="wheel-handbrake"
          label="HANDBRAKE"
          active={buttons.a}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onButton("a", d);
          }}
        />
        {resizeHandle("handbrake")}
      </div>

      <div className="gpw" style={styleFor("nitro")} {...widgetDrag("nitro")}>
        <HoldButton
          className="wheel-nitro"
          label="NITRO"
          active={buttons.b}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onButton("b", d);
          }}
        />
        {resizeHandle("nitro")}
      </div>

      <div className="gpw" style={styleFor("zero")} {...widgetDrag("zero")}>
        <button
          type="button"
          className="hold-btn menu gyro-zero"
          onClick={() => {
            if (editing) return;
            onCalibrate();
          }}
        >
          ZERO
        </button>
        {resizeHandle("zero")}
      </div>

      {editing ? (
        <div className="gpb-edit-bar">
          <p>Drag to move · corner to resize · tap Done</p>
        </div>
      ) : null}
    </div>
  );
}

function FullPedal({
  className,
  label,
  active,
  passive,
  onChange,
}: {
  className: string;
  label: string;
  active: boolean;
  passive?: boolean;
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
        if (passive) return;
        e.preventDefault();
        e.stopPropagation();
        window.getSelection()?.removeAllRanges();
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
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
