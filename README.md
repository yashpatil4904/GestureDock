# GestureDock

Your phone becomes a wireless physical interface for any computer.

## MVP

Local-first motion control: phone sensors stream over WebSocket to a desktop host that maps orientation to:

1. **3D Rotate** — tilt/rotate the phone to spin a Three.js model
2. **Timeline Scrub** — tilt to move a video playhead

## Quick start

```bash
pnpm install
pnpm dev
```

1. Desktop window opens with a QR code and pairing code.
2. On the same Wi‑Fi, open the phone URL (scan QR or type it).
3. Tap **Enable Sensors**, then **Calibrate**.
4. Tilt the phone — the active demo responds.

## Workspace

| Path | Role |
|------|------|
| `apps/desktop` | Electron host, WebSocket server, demos |
| `apps/phone` | Mobile controller (DeviceOrientation) |
| `packages/protocol` | Shared message types + mapping profiles |

## Requirements

- Node 20+
- Phone and laptop on the same Wi‑Fi
- Phone must open the **HTTPS** QR URL from the desktop (iOS Safari blocks sensors on plain HTTP)

## Try the loop

1. `pnpm install` then `pnpm dev`
2. Electron opens with a QR + 4-character code (HTTPS bridge on port `47831`)
3. Scan QR on your phone → trust the self-signed cert warning → **Connect** → **Enable sensors** → allow Motion & Orientation
4. Tilt to rotate the 3D model; switch to **Timeline Scrub** in the desktop top bar

### iOS Safari notes

- Sensors only work in a secure context (`https://` or `localhost`)
- First visit shows “This Connection Is Not Private” — use **Show Details → visit this website**
- Then Safari should prompt for motion permission when you tap **Enable sensors**
- Angle readouts on the phone should start changing when you tilt
