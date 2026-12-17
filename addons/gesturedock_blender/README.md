# GestureDock Blender addon

Drives the **active object's** rotation from your phone.

## Install

1. Blender → Edit → Preferences → Add-ons → Install…
2. Choose this folder (`gesturedock_blender`) or zip it first
3. Enable **GestureDock Object Orient**

## Use

1. Run GestureDock desktop (`pnpm dev`) so `http://127.0.0.1:47832/orient` is up
2. Pair the phone → Blender mode → **Calibrate** (that pose is relative **0,0,0**)
3. Select a mesh/empty → View3D sidebar → **GestureDock** → **Start Phone → Object**
4. Rotate the phone — the object mirrors the same axes (X←tip, Y←tilt, Z←twist)

Recalibrate on the phone any time to re-lock the object's current pose as the new base.
