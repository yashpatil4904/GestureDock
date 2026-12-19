# GestureDock

Your phone becomes a wireless controller for your PC — Blender object rotation, a full on-screen gamepad, a racing wheel, and tilt/gyro steering. Two phones can join as **Player 1** and **Player 2** (separate virtual Xbox pads) for local co-op.

## What it does

| Phone mode | What it drives on the PC |
|------------|---------------------------|
| **Blender** | Active object orientation in Blender (addon) |
| **Gamepad** | Virtual Xbox 360 controller (sticks, buttons, triggers, d-pad) |
| **Wheel** | Racing: steer + gas/brake + handbrake/nitro |
| **Gyro (Tilt)** | Tilt to steer; on-screen gas/brake/handbrake/nitro |

Desktop talks to the phone over Wi‑Fi (WebSocket). Game/racing modes feed **ViGEm** virtual Xbox pad(s) when available, and also inject **keyboard** keys for browser games that ignore gamepad triggers (W / S / Space / N, plus A/D in tilt — **P1 only** so co-op does not double-tap WASD).

---

## Quick start

```bash
pnpm install
pnpm dev
```

1. Electron opens with a **QR code** and pairing code.
2. Phone on the **same Wi‑Fi**: scan the QR (Safari/Chrome) **or** use the Android app.
3. After **Connect**, pick a mode on the phone (Blender / Gamepad / Wheel / Gyro).
4. For games: open the game window, click it once (focus), then play.
5. **Co-op:** second phone → same code → choose **P2** (or Auto). Desktop plugs a second Xbox 360 pad.

### Windows (ViGEm — required for real gamepad in games)

```bash
winget install ViGEm.ViGEmBus
```

GestureDock loads `ViGEmClient.dll` via koffi (no Electron rebuild required if the DLL is present next to `vigemclient` or under `apps/desktop/vendor/vigem/`).

If the desktop panel shows **ViGEm** / **vigem+keys** and sticks/buttons light up, the virtual pad is live. Confirm at [gamepad-tester.com](https://gamepad-tester.com).

---

## Phone modes

### 1. Blender (object orient)

Streams calibrate-relative orientation to `http://127.0.0.1:47832/orient`. The Blender addon applies it to the active object.

1. Phone: **Blender** → **Enable sensors** → hold neutral pose → **Calibrate**.
2. Blender: Install addon from `addons/gesturedock_blender` → enable **GestureDock Object Orient**.
3. Select an object → Sidebar **GestureDock** → **Start** → move the phone.

**(0, 0, 0)** = the pose you held when you tapped **Calibrate**.

| Phone motion | Object Euler |
|--------------|--------------|
| Tip forward / back (β) | X |
| Tilt left / right (γ) | Y |
| Twist (α) | Z |

### 2. Gamepad

Full touch Xbox-style pad:

- Left / right sticks, ABXY, d-pad, LB/RB, LT/RT, Back/Start  
- Stick click (L3/R3): **double-tap** near center of a stick  
- **Edit Layout**: drag controls; **Reset** restores defaults  
- Layout is saved in the phone browser (`localStorage`)

Entering Gamepad **auto-arms** OS output. Desktop shows button chips + stick/trigger meters.

### 3. Wheel

Racing layout:

| Control | Virtual pad | Keyboard (browser racers) |
|---------|-------------|---------------------------|
| Steering wheel | Left stick X | — (pad steer) |
| GAS (any press = full) | RT | **W** |
| BRAKE (any press = full) | LT | **S** |
| HANDBRAKE | A | **Space** |
| NITRO | B | **N** |

- Smooth steer + spring return to center  
- **Edit Layout**: move / resize steer, gas, brake, etc. (+/− and corner handle)  
- Click the **game window** so keyboard keys reach it  

### 4. Gyro (Tilt)

Hold the phone in **landscape**, tap **ZERO**, tilt to steer.

| Control | Output |
|---------|--------|
| Tilt left / right | Left stick X + keys **A** / **D** |
| GAS / BRAKE | RT / LT + **W** / **S** |
| HANDBRAKE / NITRO | A / B + **Space** / **N** |

**Landscape lock (Tilt only):** other modes are free to rotate. On iOS, `orientation.lock` is unreliable even from Home Screen — Gyro mode uses a **visual counter-rotation** so the UI stays landscape if iOS flips the viewport mid-tilt.

---

## Local multiplayer (two phones)

1. Start desktop; both phones scan the same QR / enter the same code.
2. On the pair screen, pick **P1**, **P2**, or **Auto** (first free slot).
3. Desktop creates **two** ViGEm Xbox 360 targets — games that support local multiplayer see two pads.
4. Racing keyboard assist (W/S/Space/N) stays on **Player 1** only.
5. Settings gear → switch slot if you need to swap P1/P2 without reconnecting.

Party-friendly titles: Smash Karts (2 pads), many itch.io / browser local co-op games that list multiple gamepads.

## Desktop panel

- **Armed** — phone input is sent to the OS / virtual pad (auto-on for Gamepad / Wheel / Gyro).  
- **P1 / P2** chips — which slots are live.  
- **Output** — `vigem`, `vigem+keys` (racing), `fallback-mouse-keys`, or `blender-object`.  
- Hotkey: **Ctrl+Shift+G** toggle arm.  
- Stick / trigger meters and button chips show the focused player’s input.

---

## Games to test

Click the game once after connecting so it has focus.

### Gamepad

| Game | URL |
|------|-----|
| Gamepad Tester | https://gamepad-tester.com |
| Smash Karts | https://www.crazygames.com/game/smash-karts |
| Shell Shockers | https://shellshock.io |
| Onyx Bay (GTA-like) | https://yasshii.itch.io/onyx-bay |
| Xbox Cloud / GeForce NOW | https://www.xbox.com/play · https://play.geforcenow.com |

### Wheel / Gyro (keyboard racers)

These titles expect **W S Space N** (and A/D for tilt). GestureDock injects those in Wheel/Gyro:

| Game | URL |
|------|-----|
| Drift Hunters | https://www.crazygames.com/game/drift-hunters |
| Madalin Stunt Cars 2 | https://poki.com/en/g/madalin-stunt-cars-2 |
| Racing Limits | https://www.crazygames.com/game/racing-limits |
| NFS Underground 2 (browser) | https://g-team.ovh/ |

---

## Phone connection details

### Safari (iOS)

- Use the **HTTPS** QR (`:47831`) and trust the cert warning.  
- Tap **Enable sensors** and allow Motion & Orientation.  
- Browser tabs suspend on screen lock — keep the screen on or use Android for background.

### Android app

```bash
pnpm --filter @gesturedock/phone cap:android
```

Native apps use cleartext `ws://LAN:47832/bridge` (shown in the pairing panel). A foreground service keeps the socket alive with the screen off (allow notifications / unrestricted battery). Tap **Disconnect** to stop.

### PowerShell tip

If `pnpm` is blocked by execution policy:

```powershell
pnpm.cmd --filter @gesturedock/desktop dev
# or
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

---

## Cloud rooms (AWS — only when LAN isn’t enough)

**Same Wi‑Fi?** Use the desktop LAN QR. No AWS needed.

**Different network / public HTTPS / hackathon judges?** Use cloud:

| Service | Role | URL |
|---------|------|-----|
| Amplify phone UI | HTTPS controller | https://main.duunjfmqs2wdv.amplifyapp.com |
| API GW WebSocket | Room join + pad relay | `wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod` |
| Desktop host | Joins room, drives **local** ViGEm | (Electron — cloud status on pairing panel) |

Flow: phone (Amplify) → AWS room → desktop → ViGEm. Details: [`infra/aws/DEPLOYED.md`](infra/aws/DEPLOYED.md).

## Workspace

| Path | Role |
|------|------|
| `apps/desktop` | Electron host, LAN bridge + cloud room host, dual ViGEm |
| `apps/phone` | Capacitor + Vite UI (LAN bridge or Amplify cloud join) |
| `packages/protocol` | Shared WebSocket protocol + profiles + player slots |
| `infra/aws` | SAM: WebSocket room relay (DynamoDB + Lambda) |
| `addons/gesturedock_blender` | Blender object-orient addon |
| `apps/desktop/vendor/vigem` | Vendored `ViGEmClient.dll` |

---

## Scripts

```bash
pnpm install          # install all packages
pnpm dev              # protocol + phone (5174) + desktop
pnpm build            # production builds
pnpm typecheck        # all packages
```

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Game says “No Gamepad Connected” | Install ViGEmBus; restart desktop; check panel says ViGEm; test [gamepad-tester.com](https://gamepad-tester.com) |
| Second phone rejected | Both P1 and P2 taken — disconnect one or switch slot in Settings |
| Only one pad in-game | Confirm both phones show P1/P2; refresh gamepad-tester; some games need a menu “add player” |
| Desktop lights up, game ignores gas/brake | Browser racer — use **Wheel** or **Gyro**; click the game; keys are W/S/Space/N (P1) |
| Text selection on buttons | Hard-refresh phone (selection is disabled in CSS) |
| iOS layout spins in Tilt | Use **Gyro** mode (visual landscape lock); hold landscape; tap ZERO |
| `pnpm` SecurityError in PowerShell | Use `pnpm.cmd` or set `RemoteSigned` for CurrentUser |
| Blender object not moving | Calibrate on phone; Start in addon; confirm `/orient` |

---

## License

Private / project-local unless otherwise noted. ViGEm / game trademarks belong to their owners.
