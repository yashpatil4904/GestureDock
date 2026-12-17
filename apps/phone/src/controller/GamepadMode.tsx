import { useCallback, useRef, useState } from "react";
import type { PadButtons, PhoneControlMode } from "@gesturedock/protocol";
import { AnalogStick } from "./AnalogStick";
import { HoldButton } from "./HoldButton";
import {
  type GamepadLayout,
  type GamepadWidgetId,
  loadGamepadLayout,
  resetGamepadLayout,
  saveGamepadLayout,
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
  const [layout, setLayout] = useState<GamepadLayout>(() => loadGamepadLayout());
  const [editing, setEditing] = useState(false);
  const [showModes, setShowModes] = useState(false);
  const dragRef = useRef<{
    id: GamepadWidgetId;
    ox: number;
    oy: number;
    startX: number;
    startY: number;
  } | null>(null);

  const updatePose = useCallback((id: GamepadWidgetId, x: number, y: number) => {
    setLayout((prev) => {
      const w = prev[id].w;
      const h = prev[id].h;
      const next = {
        ...prev,
        [id]: {
          ...prev[id],
          x: clamp(x, 0, 100 - w),
          y: clamp(y, 0, 100 - h),
        },
      };
      saveGamepadLayout(next);
      return next;
    });
  }, []);

  const onWidgetPointerDown = (id: GamepadWidgetId, e: React.PointerEvent) => {
    if (!editing) return;
    if (id === "edit" || id === "reset") return;
    e.preventDefault();
    e.stopPropagation();
    const pose = layout[id];
    dragRef.current = {
      id,
      ox: pose.x,
      oy: pose.y,
      startX: e.clientX,
      startY: e.clientY,
    };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const onRootPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const root = rootRef.current;
    if (!editing || !drag || !root) return;
    const rect = root.getBoundingClientRect();
    const dx = ((e.clientX - drag.startX) / rect.width) * 100;
    const dy = ((e.clientY - drag.startY) / rect.height) * 100;
    updatePose(drag.id, drag.ox + dx, drag.oy + dy);
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const styleFor = (id: GamepadWidgetId): React.CSSProperties => {
    const p = layout[id];
    return {
      left: `${p.x}%`,
      top: `${p.y}%`,
      width: `${p.w}%`,
      height: `${p.h}%`,
    };
  };

  return (
    <div
      ref={rootRef}
      className={`mode-gamepad-board ${editing ? "is-editing" : ""}`}
      onPointerMove={onRootPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="gpb-aura" aria-hidden />

      <div
        className="gpw gpw-back"
        style={styleFor("back")}
        onPointerDown={(e) => onWidgetPointerDown("back", e)}
      >
        <HoldButton
          className="gpb-chrome"
          label="BACK"
          active={buttons.back}
          onChange={(d) => {
            if (editing) return;
            onButton("back", d);
          }}
        />
      </div>

      <div className="gpw gpw-edit" style={styleFor("edit")}>
        <button
          type="button"
          className={`gpb-chrome gpb-edit ${editing ? "on" : ""}`}
          onClick={() => setEditing((v) => !v)}
        >
          {editing ? "Done" : "Edit Layout"}
        </button>
      </div>

      <div
        className="gpw gpw-start"
        style={styleFor("start")}
        onPointerDown={(e) => onWidgetPointerDown("start", e)}
      >
        <HoldButton
          className="gpb-chrome"
          label="START"
          active={buttons.start}
          onChange={(d) => {
            if (editing) return;
            onButton("start", d);
          }}
        />
      </div>

      <div className="gpw gpw-reset" style={styleFor("reset")}>
        <button
          type="button"
          className="gpb-chrome gpb-reset"
          onClick={() => setLayout(resetGamepadLayout())}
        >
          Reset
        </button>
      </div>

      <div
        className="gpw"
        style={styleFor("lt")}
        onPointerDown={(e) => onWidgetPointerDown("lt", e)}
      >
        <HoldButton
          className={`gpb-trigger gpb-trigger-l ${leftTrigger > 0.5 ? "active" : ""}`}
          label="LT"
          onChange={(d) => {
            if (editing) return;
            onTrigger("left", d ? 1 : 0);
          }}
        />
      </div>
      <div
        className="gpw"
        style={styleFor("lb")}
        onPointerDown={(e) => onWidgetPointerDown("lb", e)}
      >
        <HoldButton
          className="gpb-bumper"
          label="LB"
          active={buttons.lb}
          onChange={(d) => {
            if (editing) return;
            onButton("lb", d);
          }}
        />
      </div>

      <div
        className="gpw gpw-dpad"
        style={styleFor("dpad")}
        onPointerDown={(e) => onWidgetPointerDown("dpad", e)}
      >
        <div className="gpb-dpad">
          <HoldButton
            className="gpb-dpad-up"
            label="▲"
            active={buttons.dpadUp}
            onChange={(d) => {
              if (editing) return;
              onButton("dpadUp", d);
            }}
          />
          <HoldButton
            className="gpb-dpad-left"
            label="◀"
            active={buttons.dpadLeft}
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
            onChange={(d) => {
              if (editing) return;
              onButton("dpadRight", d);
            }}
          />
          <HoldButton
            className="gpb-dpad-down"
            label="▼"
            active={buttons.dpadDown}
            onChange={(d) => {
              if (editing) return;
              onButton("dpadDown", d);
            }}
          />
        </div>
      </div>

      <div
        className="gpw gpw-stick"
        style={styleFor("leftStick")}
        onPointerDown={(e) => onWidgetPointerDown("leftStick", e)}
      >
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
      </div>

      <div
        className="gpw"
        style={styleFor("rt")}
        onPointerDown={(e) => onWidgetPointerDown("rt", e)}
      >
        <HoldButton
          className={`gpb-trigger gpb-trigger-r ${rightTrigger > 0.5 ? "active" : ""}`}
          label="RT"
          onChange={(d) => {
            if (editing) return;
            onTrigger("right", d ? 1 : 0);
          }}
        />
      </div>
      <div
        className="gpw"
        style={styleFor("rb")}
        onPointerDown={(e) => onWidgetPointerDown("rb", e)}
      >
        <HoldButton
          className="gpb-bumper"
          label="RB"
          active={buttons.rb}
          onChange={(d) => {
            if (editing) return;
            onButton("rb", d);
          }}
        />
      </div>

      <div
        className="gpw gpw-face"
        style={styleFor("face")}
        onPointerDown={(e) => onWidgetPointerDown("face", e)}
      >
        <div className="gpb-face">
          <HoldButton
            className="gpb-y"
            label="Y"
            active={buttons.y}
            onChange={(d) => {
              if (editing) return;
              onButton("y", d);
            }}
          />
          <HoldButton
            className="gpb-x"
            label="X"
            active={buttons.x}
            onChange={(d) => {
              if (editing) return;
              onButton("x", d);
            }}
          />
          <HoldButton
            className="gpb-b"
            label="B"
            active={buttons.b}
            onChange={(d) => {
              if (editing) return;
              onButton("b", d);
            }}
          />
          <HoldButton
            className="gpb-a"
            label="A"
            active={buttons.a}
            onChange={(d) => {
              if (editing) return;
              onButton("a", d);
            }}
          />
        </div>
      </div>

      <div
        className="gpw gpw-stick"
        style={styleFor("rightStick")}
        onPointerDown={(e) => onWidgetPointerDown("rightStick", e)}
      >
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
      </div>

      {/* Always-visible mode switcher */}
      <button
        type="button"
        className="gpb-mode-fab"
        onClick={() => setShowModes(true)}
      >
        <span className="gpb-mode-fab-dot" />
        MODE
      </button>

      {editing ? (
        <div className="gpb-edit-bar">
          <p>Drag controls to move · tap Done</p>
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
