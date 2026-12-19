import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PadButtons, PhoneControlMode } from "@gesturedock/protocol";
import { AnalogStick } from "./AnalogStick";
import { HoldButton } from "./HoldButton";
import {
  type GamepadLayout,
  type GamepadWidgetId,
  type LayoutOrientation,
  SQUARE_WIDGETS,
  fitGamepadPose,
  layoutOrientation,
  loadGamepadLayout,
  resetGamepadLayout,
  saveGamepadLayout,
  squareWidthFromHeight,
} from "./gamepadLayout";

const MODE_OPTIONS: Array<{ id: PhoneControlMode; label: string; blurb: string }> = [
  { id: "gamepad", label: "Gamepad", blurb: "Full controller" },
  { id: "wheel", label: "Steer", blurb: "Racing wheel" },
  { id: "gyro", label: "Gyro", blurb: "Tilt to aim" },
  { id: "blender", label: "Blender", blurb: "Object 3D" },
];

interface GamepadModeProps {
  left: { x: number; y: number };
  right: { x: number; y: number };
  buttons: PadButtons;
  leftTrigger: number;
  rightTrigger: number;
  onLeft: (x: number, y: number) => void;
  onRight: (x: number, y: number) => void;
  onButton: (key: keyof PadButtons, down: boolean) => void;
  onTrigger: (side: "left" | "right", value: number) => void;
  onSelectMode: (mode: PhoneControlMode) => void;
}

type DragState = {
  id: GamepadWidgetId;
  mode: "move" | "resize";
  ox: number;
  oy: number;
  ow: number;
  oh: number;
  startX: number;
  startY: number;
};

export function GamepadMode({
  left,
  right,
  buttons,
  leftTrigger,
  rightTrigger,
  onLeft,
  onRight,
  onButton,
  onTrigger,
  onSelectMode,
}: GamepadModeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [orientation, setOrientation] = useState<LayoutOrientation>(() => layoutOrientation());
  const [layout, setLayout] = useState<GamepadLayout>(() => loadGamepadLayout(layoutOrientation()));
  const [board, setBoard] = useState({ w: 1, h: 1 });
  const [editing, setEditing] = useState(false);
  const [showModes, setShowModes] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const orientationRef = useRef(orientation);
  const boardRef = useRef(board);
  const editingRef = useRef(editing);
  orientationRef.current = orientation;
  boardRef.current = board;
  editingRef.current = editing;

  useEffect(() => {
    const sync = () => {
      const next = layoutOrientation();
      setOrientation((prev) => {
        if (prev === next) return prev;
        setLayout(loadGamepadLayout(next));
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

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const sync = () => setBoard({ w: el.clientWidth, h: el.clientHeight });
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const updatePose = useCallback((id: GamepadWidgetId, patch: Partial<GamepadLayout[GamepadWidgetId]>) => {
    setLayout((prev) => {
      const cur = prev[id];
      const w = clamp(patch.w ?? cur.w, 8, 72);
      const h = clamp(patch.h ?? cur.h, 6, 72);
      const size = boardRef.current;
      const fitted = fitGamepadPose(id, { x: patch.x ?? cur.x, y: patch.y ?? cur.y, w, h }, size.w, size.h);
      const next = {
        ...prev,
        [id]: {
          x: clamp(patch.x ?? cur.x, 0, 100 - fitted.w),
          y: clamp(patch.y ?? cur.y, 0, 100 - fitted.h),
          w,
          h,
        },
      };
      saveGamepadLayout(next, orientationRef.current);
      return next;
    });
  }, []);

  const beginDrag = (id: GamepadWidgetId, mode: "move" | "resize", e: React.PointerEvent) => {
    if (!editingRef.current) return;
    if (id === "edit" || id === "reset") return;
    e.preventDefault();
    e.stopPropagation();
    const size = boardRef.current;
    const pose = fitGamepadPose(id, layout[id], size.w, size.h);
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
      /* Some WebViews reject capture; window listeners still track the drag. */
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const root = rootRef.current;
      if (!editingRef.current || !drag || !root) return;
      const rect = root.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) return;
      const dx = ((e.clientX - drag.startX) / rect.width) * 100;
      const dy = ((e.clientY - drag.startY) / rect.height) * 100;
      if (drag.mode === "move") {
        updatePose(drag.id, { x: drag.ox + dx, y: drag.oy + dy });
        return;
      }
      if (SQUARE_WIDGETS.has(drag.id)) {
        const fromWidth = drag.ow + dx;
        const fromHeight = drag.ow + squareWidthFromHeight(dy, rect.width, rect.height);
        const w = Math.abs(dx) >= Math.abs(squareWidthFromHeight(dy, rect.width, rect.height)) ? fromWidth : fromHeight;
        updatePose(drag.id, { w });
        return;
      }
      updatePose(drag.id, { w: drag.ow + dx, h: drag.oh + dy });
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

  const styleFor = (id: GamepadWidgetId): React.CSSProperties => {
    const p = fitGamepadPose(id, layout[id], board.w, board.h);
    return {
      left: `${p.x}%`,
      top: `${p.y}%`,
      width: `${p.w}%`,
      height: `${p.h}%`,
    };
  };

  const widgetDrag = (id: GamepadWidgetId) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest(".gpw-resize")) return;
      beginDrag(id, "move", e);
    },
  });

  const resizeHandle = (id: GamepadWidgetId) =>
    editing ? (
      <span
        className="gpw-resize"
        onPointerDown={(e) => beginDrag(id, "resize", e)}
      />
    ) : null;

  return (
    <div
      ref={rootRef}
      className={`mode-gamepad-board ${editing ? "is-editing" : ""} ${orientation}`}
    >
      <div className="gpb-aura" aria-hidden />

      <div className="gpw gpw-back" style={styleFor("back")} {...widgetDrag("back")}>
        <HoldButton
          className="gpb-chrome"
          label="BACK"
          active={buttons.back}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onButton("back", d);
          }}
        />
        {resizeHandle("back")}
      </div>

      <div className="gpw gpw-edit" style={styleFor("edit")}>
        <button
          type="button"
          className={`gpb-chrome gpb-edit ${editing ? "on" : ""}`}
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? "Done" : "Edit"}
        </button>
      </div>

      <div className="gpw gpw-start" style={styleFor("start")} {...widgetDrag("start")}>
        <HoldButton
          className="gpb-chrome"
          label="START"
          active={buttons.start}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onButton("start", d);
          }}
        />
        {resizeHandle("start")}
      </div>

      <div className="gpw gpw-reset" style={styleFor("reset")}>
        <button
          type="button"
          className="gpb-chrome gpb-reset"
          onClick={() => setLayout(resetGamepadLayout(orientation))}
        >
          Reset
        </button>
      </div>

      <div className="gpw" style={styleFor("lt")} {...widgetDrag("lt")}>
        <HoldButton
          className={`gpb-trigger gpb-trigger-l ${leftTrigger > 0.5 ? "active" : ""}`}
          label="LT"
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onTrigger("left", d ? 1 : 0);
          }}
        />
        {resizeHandle("lt")}
      </div>
      <div className="gpw" style={styleFor("lb")} {...widgetDrag("lb")}>
        <HoldButton
          className="gpb-bumper"
          label="LB"
          active={buttons.lb}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onButton("lb", d);
          }}
        />
        {resizeHandle("lb")}
      </div>

      <div className="gpw gpw-dpad" style={styleFor("dpad")} {...widgetDrag("dpad")}>
        <div className="gpb-dpad">
          <HoldButton
            className="gpb-dpad-up"
            label="▲"
            active={buttons.dpadUp}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("dpadUp", d);
            }}
          />
          <HoldButton
            className="gpb-dpad-left"
            label="◀"
            active={buttons.dpadLeft}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("dpadLeft", d);
            }}
          />
          <span className="gpb-dpad-hub" />
          <HoldButton
            className="gpb-dpad-right"
            label="▶"
            active={buttons.dpadRight}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("dpadRight", d);
            }}
          />
          <HoldButton
            className="gpb-dpad-down"
            label="▼"
            active={buttons.dpadDown}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("dpadDown", d);
            }}
          />
        </div>
        {resizeHandle("dpad")}
      </div>

      <div className="gpw gpw-stick" style={styleFor("leftStick")} {...widgetDrag("leftStick")}>
        {editing ? (
          <div className="gpb-stick-ghost">LS</div>
        ) : (
          <AnalogStick
            value={left}
            onChange={onLeft}
            clickActive={buttons.ls}
            onClick={(d) => onButton("ls", d)}
          />
        )}
        {resizeHandle("leftStick")}
      </div>

      <div className="gpw" style={styleFor("rt")} {...widgetDrag("rt")}>
        <HoldButton
          className={`gpb-trigger gpb-trigger-r ${rightTrigger > 0.5 ? "active" : ""}`}
          label="RT"
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onTrigger("right", d ? 1 : 0);
          }}
        />
        {resizeHandle("rt")}
      </div>
      <div className="gpw" style={styleFor("rb")} {...widgetDrag("rb")}>
        <HoldButton
          className="gpb-bumper"
          label="RB"
          active={buttons.rb}
          passive={editing}
          onChange={(d) => {
            if (editing) return;
            onButton("rb", d);
          }}
        />
        {resizeHandle("rb")}
      </div>

      <div className="gpw gpw-face" style={styleFor("face")} {...widgetDrag("face")}>
        <div className="gpb-face">
          <HoldButton
            className="gpb-y"
            label="Y"
            active={buttons.y}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("y", d);
            }}
          />
          <HoldButton
            className="gpb-x"
            label="X"
            active={buttons.x}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("x", d);
            }}
          />
          <HoldButton
            className="gpb-b"
            label="B"
            active={buttons.b}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("b", d);
            }}
          />
          <HoldButton
            className="gpb-a"
            label="A"
            active={buttons.a}
            passive={editing}
            onChange={(d) => {
              if (editing) return;
              onButton("a", d);
            }}
          />
        </div>
        {resizeHandle("face")}
      </div>

      <div className="gpw gpw-stick" style={styleFor("rightStick")} {...widgetDrag("rightStick")}>
        {editing ? (
          <div className="gpb-stick-ghost">RS</div>
        ) : (
          <AnalogStick
            value={right}
            onChange={onRight}
            clickActive={buttons.rs}
            onClick={(d) => onButton("rs", d)}
          />
        )}
        {resizeHandle("rightStick")}
      </div>

      {editing ? null : (
        <button type="button" className="gpb-mode-fab" onClick={() => setShowModes(true)}>
          <span className="gpb-mode-fab-dot" />
          MODE
        </button>
      )}

      {editing ? (
        <div className="gpb-edit-bar">
          <p>Drag to move · corner to resize · tap Done</p>
        </div>
      ) : null}

      {showModes ? (
        <div className="gpb-mode-overlay" onClick={() => setShowModes(false)}>
          <div className="gpb-mode-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="gpb-mode-head">
              <h2>Controller Mode</h2>
              <button type="button" className="gpb-chrome gpb-reset" onClick={() => setShowModes(false)}>
                Close
              </button>
            </div>
            <div className="gpb-mode-grid">
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`gpb-mode-card ${opt.id === "gamepad" ? "current" : ""}`}
                  onClick={() => {
                    setShowModes(false);
                    onSelectMode(opt.id);
                  }}
                >
                  <strong>{opt.label}</strong>
                  <span>{opt.blurb}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
