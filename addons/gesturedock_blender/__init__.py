bl_info = {
    "name": "GestureDock Object Orient",
    "author": "GestureDock",
    "version": (0, 4, 0),
    "blender": (3, 6, 0),
    "location": "View3D > Sidebar > GestureDock",
    "description": "Drive the active object's rotation from your phone orientation",
    "category": "3D View",
}

import json
import math
import urllib.error
import urllib.request

import bpy
from mathutils import Euler, Quaternion

_timer_running = False
_last_calibrate_seq = -1
_base_quat = None
_prev_rel = None


def _fetch_orient(url: str):
    req = urllib.request.Request(url, headers={"Cache-Control": "no-store"})
    with urllib.request.urlopen(req, timeout=0.08) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _object_base_quat(obj):
    if obj.rotation_mode == "QUATERNION":
        return obj.rotation_quaternion.copy()
    if obj.rotation_mode == "AXIS_ANGLE":
        return obj.rotation_quaternion.copy()
    return obj.rotation_euler.to_quaternion()


def _rel_quat_from_payload(data):
    """Prefer continuous remapped quaternion from the phone."""
    if all(k in data for k in ("qw", "qx", "qy", "qz")):
        q = Quaternion(
            (
                float(data["qw"]),
                float(data["qx"]),
                float(data["qy"]),
                float(data["qz"]),
            )
        )
        if q.magnitude > 1e-8:
            q.normalize()
            return q
    # Legacy Euler fallback (can jump at plane crossings)
    return Euler(
        (
            math.radians(float(data.get("x", 0.0))),
            math.radians(float(data.get("y", 0.0))),
            math.radians(float(data.get("z", 0.0))),
        ),
        "XYZ",
    ).to_quaternion()


def _match_hemisphere(q, prev):
    if prev is None:
        return q
    if q.dot(prev) < 0.0:
        q = Quaternion((-q.w, -q.x, -q.y, -q.z))
    return q


def _scale_quat(q: Quaternion, scale: float) -> Quaternion:
    if abs(scale - 1.0) < 1e-6:
        return q
    axis, angle = q.to_axis_angle()
    return Quaternion(axis, angle * scale)


def _flip_quat(q: Quaternion, invert_x: bool, invert_y: bool, invert_z: bool) -> Quaternion:
    w, x, y, z = q.w, q.x, q.y, q.z
    if invert_x:
        x = -x
    if invert_y:
        y = -y
    if invert_z:
        z = -z
    out = Quaternion((w, x, y, z))
    out.normalize()
    return out


def _poll_orient():
    global _last_calibrate_seq, _base_quat, _timer_running, _prev_rel

    props = bpy.context.scene.gesturedock
    if not props.enabled:
        _timer_running = False
        return None

    obj = bpy.context.view_layer.objects.active
    if obj is None or obj.type not in {"MESH", "EMPTY", "ARMATURE", "LIGHT", "CAMERA"}:
        return 0.1

    try:
        data = _fetch_orient(props.endpoint)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError):
        return 0.15

    if not data.get("active"):
        return 0.1

    seq = int(data.get("calibrateSeq", 0))
    if seq != _last_calibrate_seq:
        _last_calibrate_seq = seq
        _base_quat = _object_base_quat(obj)
        _prev_rel = None
        props.status = f"Calibrated base @ seq {seq}"

    if _base_quat is None:
        _base_quat = _object_base_quat(obj)

    rel = _rel_quat_from_payload(data)
    rel = _match_hemisphere(rel, _prev_rel)
    _prev_rel = rel.copy()
    rel = _flip_quat(rel, props.invert_x, props.invert_y, props.invert_z)
    rel = _scale_quat(rel, float(props.sensitivity))

    # Continuous composition — stays smooth across XY / YZ / XZ crossings
    final_q = _base_quat @ rel
    final_q.normalize()
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = final_q

    return 1.0 / max(12.0, float(props.hz))


class GESTUREDOCK_OT_start(bpy.types.Operator):
    bl_idname = "gesturedock.start"
    bl_label = "Start Phone → Object"
    bl_description = "Poll GestureDock and rotate the active object with the phone"

    def execute(self, context):
        global _timer_running, _last_calibrate_seq, _base_quat, _prev_rel
        props = context.scene.gesturedock
        props.enabled = True
        _last_calibrate_seq = -1
        _base_quat = None
        _prev_rel = None
        if not _timer_running:
            bpy.app.timers.register(_poll_orient, first_interval=0.05)
            _timer_running = True
        props.status = "Listening — Calibrate on phone"
        self.report({"INFO"}, "GestureDock object orient started")
        return {"FINISHED"}


class GESTUREDOCK_OT_stop(bpy.types.Operator):
    bl_idname = "gesturedock.stop"
    bl_label = "Stop"
    bl_description = "Stop driving the object from the phone"

    def execute(self, context):
        global _timer_running
        context.scene.gesturedock.enabled = False
        context.scene.gesturedock.status = "Stopped"
        _timer_running = False
        if bpy.app.timers.is_registered(_poll_orient):
            bpy.app.timers.unregister(_poll_orient)
        self.report({"INFO"}, "GestureDock stopped")
        return {"FINISHED"}


class GESTUREDOCK_PT_panel(bpy.types.Panel):
    bl_label = "GestureDock"
    bl_idname = "GESTUREDOCK_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "GestureDock"

    def draw(self, context):
        layout = self.layout
        props = context.scene.gesturedock
        layout.label(text="Phone rotates the active object")
        layout.prop(props, "endpoint")
        layout.prop(props, "sensitivity")
        layout.prop(props, "hz")
        row = layout.row(align=True)
        row.prop(props, "invert_x", text="Flip X")
        row.prop(props, "invert_y", text="Flip Y")
        row.prop(props, "invert_z", text="Flip Z")
        layout.separator()
        if props.enabled:
            layout.operator("gesturedock.stop", icon="PAUSE")
        else:
            layout.operator("gesturedock.start", icon="PLAY")
        layout.label(text=props.status)


class GestureDockSettings(bpy.types.PropertyGroup):
    enabled: bpy.props.BoolProperty(default=False)
    endpoint: bpy.props.StringProperty(
        name="Orient URL",
        default="http://127.0.0.1:47832/orient",
        description="GestureDock desktop orient endpoint",
    )
    sensitivity: bpy.props.FloatProperty(name="Sensitivity", default=1.0, min=0.1, max=3.0)
    hz: bpy.props.FloatProperty(name="Update Hz", default=30.0, min=10.0, max=60.0)
    invert_x: bpy.props.BoolProperty(name="Invert X", default=False)
    invert_y: bpy.props.BoolProperty(name="Invert Y", default=False)
    invert_z: bpy.props.BoolProperty(name="Invert Z", default=False)
    status: bpy.props.StringProperty(default="Idle")


classes = (
    GestureDockSettings,
    GESTUREDOCK_OT_start,
    GESTUREDOCK_OT_stop,
    GESTUREDOCK_PT_panel,
)


def register():
    for cls in classes:
        bpy.utils.register_class(cls)
    bpy.types.Scene.gesturedock = bpy.props.PointerProperty(type=GestureDockSettings)


def unregister():
    global _timer_running
    if bpy.app.timers.is_registered(_poll_orient):
        bpy.app.timers.unregister(_poll_orient)
    _timer_running = False
    del bpy.types.Scene.gesturedock
    for cls in reversed(classes):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
