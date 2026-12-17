# GestureDock

Your phone becomes a wireless physical interface for any computer.

## What it is

Your phone becomes a **3D motion controller** for the PC: Blender, games, and in-app demos.

Desktop maps orientation to a virtual pad (ViGEm when available, otherwise mouse look + arrow keys).

## Quick start

```bash
pnpm install
pnpm dev
```

1. Electron opens with QR + pairing code.
2. Phone on same Wi‑Fi: scan QR (Safari) **or** native Android app + cleartext WS.
3. On desktop pick **Game Steer** / **3D Orbit** / **Blender View**, then **Arm OS control**.
4. Focus Blender or a game and tilt. Hotkey: `Ctrl+Shift+G` arm/disarm.

### Safari (iOS)

- Use the **HTTPS** QR (`:47831`) and trust the cert warning.
- Tap **Enable sensors** and allow Motion & Orientation.

### Android app

```bash
pnpm --filter @gesturedock/phone cap:android
```

Requires Android Studio. Native apps connect via cleartext `ws://LAN:47832/bridge` (shown in the pairing panel).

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
