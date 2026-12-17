# GestureDock

Your phone becomes a wireless physical interface for any computer.

## What it is

Your phone becomes a **3D motion controller** for the PC: Blender object rotation, games, and demos.

**Blender Object** mode streams calibrate-relative orientation to `http://127.0.0.1:47832/orient`. The Blender addon applies those angles to the active object so it mirrors your phone.

Gamepad profiles still map orientation to a virtual pad (ViGEm when available, otherwise mouse + keys).

## Quick start

```bash
pnpm install
pnpm dev
```

1. Electron opens with QR + pairing code.
2. Phone on same Wi‑Fi: scan QR (Safari) **or** native Android app + cleartext WS.
3. Phone: open **Blender** mode → **Enable sensors** → hold your neutral grip → **Calibrate**.
4. Blender: Preferences → Add-ons → Install from `addons/gesturedock_blender` → enable **GestureDock Object Orient**.
5. Select an object → Sidebar **GestureDock** → **Start Phone → Object** → tilt the phone.

### Phone (0, 0, 0)

There is no fixed world zero. **(0, 0, 0)** is whatever pose you held when you tapped **Calibrate**. Relative mapping:

| Phone axis | Meaning | Object Euler |
|------------|---------|--------------|
| beta | tip forward / back | X |
| gamma | tilt left / right | Y |
| alpha | twist | Z |

Absolute DeviceOrientation at flat screen-up is roughly β≈0, γ≈0, α=compass heading — we subtract that at Calibrate so the object only moves when *you* move.

### Safari (iOS)

- Use the **HTTPS** QR (`:47831`) and trust the cert warning.
- Tap **Enable sensors** and allow Motion & Orientation.

### Android app

```bash
pnpm --filter @gesturedock/phone cap:android
```

Requires Android Studio. Native apps connect via cleartext `ws://LAN:47832/bridge` (shown in the pairing panel).

While connected, the **Android app** starts a foreground service (persistent GestureDock notification + CPU wake lock) so the WebSocket survives screen-off. Allow notifications (and battery unrestricted if prompted). Tap **Disconnect** to stop.

If the socket still drops, the app auto-reconnects until you disconnect.

### Safari / browser

Browsers suspend tabs when the screen locks — use the Android app for screen-off control.

### ViGEm (real Xbox pad)

ViGEmBus is recommended (already installable via `winget install ViGEm.ViGEmBus`).  
Native Node bindings (`vigemclient`) need **VS C++ Build Tools**, then:

```bash
pnpm --filter @gesturedock/desktop exec electron-rebuild -f -w vigemclient
```

Until then, armed mode uses **mouse + arrow keys** so control still works outside GestureDock.

## Workspace

| Path | Role |
|------|------|
| `apps/desktop` | Electron host, bridge, OS controller |
| `apps/phone` | Capacitor + Vite controller UI |
| `packages/protocol` | Shared motion protocol + profiles |
