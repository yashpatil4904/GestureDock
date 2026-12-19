# GestureDock

GestureDock turns a phone into a wireless controller for a Windows PC. The phone UI sends sticks, buttons, triggers, wheel, and gyro over a WebSocket. The desktop host applies those frames to a virtual Xbox 360 pad through ViGEm, so games see a real controller.

Two phones can join the same session as **Player 1** and **Player 2**. Each phone owns its own player slot, and the desktop plugs a separate ViGEm Xbox 360 target for that slot. Because the transport, the room relay, and the virtual pads are all keyed by that slot, both gamepads stay fluent at the same time: P1 input updates pad 1, P2 input updates pad 2, and a late frame from one phone does not overwrite the other.

| Phone mode | What the PC receives |
|---|---|
| **Blender** | Active-object orientation for the Blender addon |
| **Gamepad** | Full Xbox-style pad: sticks, ABXY, d-pad, shoulders, triggers, Back/Start |
| **Wheel** | Steering on left stick X, gas/brake on RT/LT, handbrake and nitro |
| **Gyro (Tilt)** | Tilt steers; on-screen gas, brake, handbrake, and nitro |

Racing modes also inject keyboard keys for browser games that ignore pad triggers (`W` / `S` / `Space` / `N`, plus `A` / `D` in tilt). Those keys stay on **Player 1**, so a second phone does not double-tap the same keys.

---

## Why this architecture keeps two gamepads fluent

A gamepad stream is a continuous state update, about 50 times a second per phone. Two phones means two independent streams. The design keeps those streams separate from the phone all the way to XInput.

1. **Each phone is assigned a player slot (`1` or `2`).** The pairing handshake returns that slot. Every `pad_state` frame carries `playerSlot`, so the desktop always knows which virtual pad to update.
2. **The desktop owns one ViGEm Xbox 360 target per slot.** Windows and games enumerate those as distinct XInput controllers. Co-op titles can then put phone A on Player 1 and phone B on Player 2.
3. **Player 2’s virtual pad is plugged when the second phone joins.** Xbox and Game Pass often collapse two pads that appear at the same instant into a single player. Plugging P1 at startup, then P2 on the second join, gives Windows time to assign a second XInput index.
4. **LAN WebSocket is the primary path.** On the same Wi‑Fi the phone talks straight to the PC. Both pads stay at the local send rate, and the frames never leave the network.
5. **The cloud path is a room relay, and the virtual pads stay on the PC.** AWS carries the same `pad_state` messages when the phone cannot reach the LAN bridge. The desktop host still writes ViGEm locally. Because the relay forwards by room and the desktop applies frames by slot, two cloud phones still drive two pads.
6. **Cloud sends are paced, and the desktop keeps the newest frame per slot.** Each phone caps cloud traffic at one frame every 50 ms, with an immediate send when a button, stick, or trigger changes. API Gateway and Lambda can deliver frames out of order, so the desktop drops a stale timestamp for that slot only. P1 and P2 each keep their own newest frame, which is what makes both pads feel continuous over the relay.
7. **Lambda memory is 512 MB.** Two phones relaying pad frames at the cloud rate need headroom. At 128 MB the relay slowed down and dropped connections; 512 MB keeps join and relay latency short enough for live sticks and buttons.
8. **A controller join succeeds only while the desktop host is in that room.** The phone then knows the PC is actually listening. A stale code is rejected instead of showing a live pad that the game never receives.

The same pairing code is the LAN code and the cloud room id. One code on the desktop is enough for either path, and both phones use that code to land in the same two-slot session.

---

## System map

```text
Phone (browser or Android app)
        |  pad_state + playerSlot
        v
   LAN bridge on the PC                 Cloud room (when LAN cannot be used)
   HTTPS :47831  /  WS :47832           Amplify UI  ->  API Gateway WebSocket
        |                               Lambda relay  ->  DynamoDB room members
        |                                        |
        +---------------- desktop host ----------+
                         |
              ViGEm Xbox 360 pad for slot 1
              ViGEm Xbox 360 pad for slot 2
                         |
                    Windows / the game
```

| Piece | Role |
|---|---|
| `apps/phone` | Controller UI. Vite in the browser, Capacitor for the Android APK. |
| `apps/desktop` | Electron host. LAN bridge, cloud room host, dual ViGEm, keyboard assist, Blender orient server. |
| `packages/protocol` | Shared message types, ports, profiles, and player slots. Phone, desktop, and the relay all speak this contract. |
| `infra/aws` | SAM stack `gesturedock-rooms`: WebSocket API, Lambda, DynamoDB. |
| `addons/gesturedock_blender` | Reads `http://127.0.0.1:47832/orient` and rotates the active Blender object. |
| `apps/desktop/vendor/vigem` | Vendored `ViGEmClient.dll`. |

Dev ports stay fixed: phone UI `5174`, desktop renderer `5173`, LAN HTTPS/WSS `47831`, cleartext bridge `47832`.

---

## Connection paths

Use the path that matches where the phone is. The desktop panel shows the LAN QR, the native WebSocket URL, and the cloud link for the current code.

### Same Wi‑Fi (preferred)

The phone and the PC share a local WebSocket. This is the lowest-latency path for both gamepads.

| Client | How it connects | Why |
|---|---|---|
| iPhone / Android browser | Scan the HTTPS QR (`https://<PC-LAN-IP>:47831/?code=…`) and trust the local certificate | Safari and Chrome need a secure context for motion sensors. The bridge serves the phone page and `wss://…:47831/bridge` on that origin. |
| Android app | Scan the same QR. The app rewrites it to `ws://<PC-LAN-IP>:47832/bridge` | Android WebView rejects the PC’s self-signed `wss://` certificate. Cleartext on the LAN avoids that trust failure. The app allows cleartext for this local socket. |
| Phone on the LAN page `http://<PC-LAN-IP>:5174` | Enter the code with a blank desktop address | That page can open `ws://<PC>:47832/bridge` directly. |

The pairing code rotates when the desktop restarts or when you press **New code**. Use the code currently shown on the PC.

### Cloud room (phone cannot reach the PC)

A home PC sits behind Wi‑Fi NAT. A phone on mobile data, another network, or a public HTTPS page cannot open `192.168.x.x:47831`. The cloud room is the meeting point:

1. The desktop joins `wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod` as `host` for the current pairing code.
2. The phone opens the Amplify controller, or the Android app with only the room code, and joins as `controller`.
3. Lambda checks that a live host is in the room, assigns a free slot, and relays `pad_state` to the desktop.
4. The desktop applies the frame to the ViGEm pad for that slot.

| Live endpoint | Purpose |
|---|---|
| Phone UI | https://main.duunjfmqs2wdv.amplifyapp.com |
| Room WebSocket | `wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod` |
| Stack | `gesturedock-rooms` in `us-east-1` |

Wait until the desktop pairing panel shows **Cloud linked**, then connect with the code on the PC.

### Why each deployment choice

| Choice | Why it is there | What it does for the pads |
|---|---|---|
| **WebSocket**, not HTTP polling | Sticks and triggers are a live state, not a page load. One open socket carries every frame. | Both phones keep a steady stream instead of waiting on request round-trips. |
| **LAN bridge on the PC** | Same-Wi‑Fi play stays local. No cloud hop, no public deploy required to demo. | Full local rate for P1 and P2. |
| **HTTPS `:47831` with a local certificate** | iOS motion sensors require HTTPS. The QR opens the phone page on the bridge itself. | Browser phones can pair and stream gyro without a store install. |
| **Cleartext `:47832`** | The Android app can open `ws://` on the LAN. Blender also reads `/orient` on this port. | The APK connects without trusting a self-signed certificate, so the LAN pad stream actually starts. |
| **Short pairing code** | Easy to type, and the same value is the cloud room id. | Both phones join one session and receive distinct slots. |
| **Amplify HTTPS phone UI** | A public HTTPS origin gives iOS sensors and a shareable link when the judge or player is off the LAN. | Off-network phones still run the same controller and join by code. |
| **API Gateway WebSocket** | Phones and the desktop can hold long-lived sockets to AWS even though the PC has no public address. | Cloud P1 and P2 stay connected for the whole match. |
| **Lambda join + relay** | Join assigns slots and rejects a controller when the desktop is absent. Relay forwards protocol JSON to the other members of that room. | A phone only goes live when the PC host is in the room, and each frame is delivered to that host. |
| **DynamoDB, on-demand, with TTL** | Room membership is a small set of connection records. Pay-per-request fits bursty demos, and TTL removes stale rows. | Slot occupancy stays accurate, so the second phone gets the free pad. |
| **Lambda 512 MB** | Relay work is small, but two pad streams plus DynamoDB and `PostToConnection` need CPU and memory headroom. | Join and relay stay fast enough that buttons and sticks do not hitch. |
| **Cloud send interval of 50 ms** | Two phones at an uncapped local rate overload the relay. Buttons and stick changes still send immediately; idle frames heartbeat. | Both cloud pads stay responsive without flooding the room. |
| **Per-slot stale-frame drop on the desktop** | Cloud delivery can reorder packets. | A late P1 frame cannot snap P1 backward, and P2 is judged on its own timestamps. |
| **ViGEmBus + one Xbox 360 target per slot** | Games that support controllers read XInput. A virtual Xbox 360 pad is what those games already understand. | Two phones become two controllers. |
| **ViGEm stays on the PC** | The game runs on that machine. A cloud service cannot plug a pad into the player’s Windows session. | AWS only moves messages; the fluent pad output is local. |
| **`ViGEmClient.dll` loaded with koffi** | The desktop can talk to ViGEm without rebuilding a native Electron module. | Virtual pads come up with the app as long as the bus driver and DLL are present. |
| **Keyboard assist on Player 1 only** | Some browser racers listen for keys and ignore triggers. | Wheel and gyro still work in those games, and P2 does not fight P1 for WASD. |
| **pnpm workspace + shared protocol** | Phone, desktop, and relay must agree on `pad_state`, `playerSlot`, and ports. | A second phone is just another protocol client on the free slot. |
| **AWS SAM** | The WebSocket API, three Lambdas, IAM, and the table deploy as one stack. | The room relay can be recreated with the same join and relay contract. |
| **Capacitor Android app** | A installed app can scan the QR, use cleartext LAN sockets, keep the screen awake, and hold the session with a foreground service. | The phone keeps sending pad frames when the browser tab would sleep. |

Same Wi‑Fi play uses the LAN bridge. The AWS pieces are there for off-LAN phones, mobile data, and a public HTTPS link.

---

## Quick start

Requirements: Node.js 20+, pnpm, and Windows for virtual gamepads.

```powershell
pnpm install
pnpm dev
```

If PowerShell blocks `pnpm`, use `pnpm.cmd`:

```powershell
pnpm.cmd install
pnpm.cmd dev
```

1. Install the ViGEm bus driver (once):

```powershell
winget install ViGEm.ViGEmBus
```

2. Electron opens with a QR code and a pairing code.
3. On the phone, scan the QR or enter that code, then **Connect**.
4. Pick **Gamepad**, **Wheel**, **Gyro**, or **Blender**.
5. Click the game window once so it has focus.
6. Confirm the pad at [gamepad-tester.com](https://gamepad-tester.com). The desktop panel should show **vigem** or **vigem+keys**.

### Co-op

1. Start the desktop and wait for the pairing code.
2. Phone A connects and takes **P1** (or **Auto**).
3. Phone B connects with the same code and takes **P2** (or **Auto**).
4. The desktop plugs the second Xbox 360 pad when P2 joins.
5. In the game, press **A** on each pad if the title asks each controller to join.
6. Settings on the phone can switch slot if the other slot is free.

Both phones can use LAN, both can use the cloud room, or they can mix, as long as both use the current code and the desktop host is running.

---

## Phone modes

### Blender

1. Phone: **Blender** → **Enable sensors** → hold a neutral pose → **Calibrate**.
2. Blender: install `addons/gesturedock_blender`, enable **GestureDock Object Orient**.
3. Select an object → sidebar **GestureDock** → **Start**.

The calibrate pose is relative `(0, 0, 0)`. Tip maps to X, tilt to Y, twist to Z. The desktop publishes orientation at `http://127.0.0.1:47832/orient`.

### Gamepad

Left and right sticks, ABXY, d-pad, LB/RB, LT/RT, Back/Start. Double-tap near the center of a stick for L3/R3. **Edit Layout** drags controls; the layout is saved on that phone. Entering Gamepad arms desktop output.

### Wheel

| Control | Virtual pad | Keyboard (Player 1) |
|---|---|---|
| Steering | Left stick X | — |
| Gas | RT | `W` |
| Brake | LT | `S` |
| Handbrake | A | `Space` |
| Nitro | B | `N` |

**Edit Layout** moves and resizes controls.

### Gyro

Hold the phone in landscape, tap **ZERO**, and tilt to steer. Tilt drives left stick X and, for Player 1, `A` / `D`. Gas and brake match Wheel. Gyro mode keeps a landscape layout; on iOS the UI counter-rotates if the viewport flips.

---

## Deploy

### 1. Run the desktop locally

The PC app is the host. It must be running for either path, because ViGEm and the game are on that machine.

```powershell
pnpm.cmd dev
```

Check the bridge:

```powershell
Invoke-RestMethod http://127.0.0.1:47832/health
```

`code` is the value phones must enter. `slots` shows whether P1 and P2 are taken. `clientCount` is the number of paired phones on the LAN bridge.

Production build of the workspace:

```powershell
pnpm.cmd build
```

### 2. Build the Android app

The debug APK does not need Android Studio open. It needs the Android SDK (`ANDROID_HOME` or `%LOCALAPPDATA%\Android\Sdk`) and a JDK. The build script uses the Android Studio JBR when it is installed.

```powershell
pnpm.cmd --filter @gesturedock/phone apk:debug
```

Output:

- `apps/phone/dist-apk/GestureDock-debug.apk`
- Gradle output: `apps/phone/android/app/build/outputs/apk/debug/app-debug.apk`

Install that APK on the phone. On the same Wi‑Fi, scan the desktop QR. The app connects to `ws://<PC-LAN-IP>:47832/bridge`. With only the room code, the app joins the cloud room, and the desktop must show **Cloud linked**.

Allow notifications and unrestricted battery if the session should stay up with the screen off. **Disconnect** on the phone ends the session.

### 3. Deploy the AWS room relay

This stack is the off-LAN meeting point. It does not replace the desktop app.

Prerequisites: AWS CLI credentials for the account, and AWS SAM CLI.

```powershell
cd infra/aws
npm install --prefix src
sam.cmd build
sam.cmd deploy
```

`infra/aws/samconfig.toml` deploys stack `gesturedock-rooms` to `us-east-1` with stage `prod`. The WebSocket URL is the stack output `WebSocketURL`.

What the stack creates:

| Resource | Job |
|---|---|
| API Gateway WebSocket `GestureDockRooms` | `$connect`, `$disconnect`, `join`, `relay`, `$default` |
| `ConnectFunction` | Records a pending connection until the client sends `join` |
| `DefaultFunction` | Join, slot assignment, host check, and relay |
| `DisconnectFunction` | Frees the slot and tells the room the peer left |
| DynamoDB table | Room members, connection map, TTL |

Client messages:

```json
{ "action": "join", "room": "ABCD", "role": "host" }
{ "action": "join", "room": "ABCD", "role": "controller", "playerSlot": 1, "deviceId": "…" }
{ "action": "relay", "room": "ABCD", "message": { "type": "pad_state", "playerSlot": 1 } }
```

A controller join is accepted only when that room already has a live host. The first free slot is assigned when the phone asks for **Auto**. A taken slot is rejected.

After deploy, the desktop and phone builds must use that WebSocket URL. The current default is `wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod`. If the API id changes, update `apps/desktop/src/main/cloudConfig.ts` and `apps/phone/src/cloudConfig.ts`, or set `GESTUREDOCK_CLOUD_WS` on the desktop and `VITE_CLOUD_WS` when building the phone UI.

### 4. Deploy the Amplify phone UI

Amplify hosts the controller as public HTTPS. The desktop cloud link points at:

`https://main.duunjfmqs2wdv.amplifyapp.com/?code=<CODE>`

Build the phone UI with the room WebSocket baked in:

```powershell
$env:VITE_CLOUD_WS = "wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod"
pnpm.cmd --filter @gesturedock/phone build
```

Zip `apps/phone/dist` so paths inside the zip use `/`. Upload that zip as an Amplify deployment for the app. After the deploy finishes, open the Amplify URL, enter the code from a running desktop, and connect.

A phone UI change is live on LAN and in a newly built APK as soon as those are refreshed or rebuilt. The Amplify site changes only after this upload.

### 5. What “deployed” means for a demo

| Audience | What must be running |
|---|---|
| Same room, same Wi‑Fi | Desktop app + ViGEm. Phones use the LAN QR or the APK. |
| Phone on mobile data or another network | Desktop app + ViGEm, desktop **Cloud linked**, AWS stack, and either the APK or the Amplify page. |
| New phone UI on the public link | Rebuild and upload the Amplify zip. |
| New phone UI on the APK | Rebuild and reinstall the APK. |

The desktop process is part of every demo. Cloud deployment publishes the phone page and the room relay; the virtual gamepads are created on the PC when the phones join.

---

## Desktop panel

- **Armed** — phone input is sent to the virtual pad. Gamepad, Wheel, and Gyro arm automatically. **Ctrl+Shift+G** toggles arm.
- **P1 / P2** — which slots are live.
- **Output** — `vigem`, `vigem+keys`, `fallback-mouse-keys`, or `blender-object`.
- **Cloud linked** — the desktop host is in the AWS room for the current code.
- Stick, trigger, and button readouts follow the player who last sent input.

---

## Games to try

Click the game window after connecting.

| Game | Mode | URL |
|---|---|---|
| Gamepad Tester | Gamepad, one or two pads | https://gamepad-tester.com |
| Smash Karts | Two pads | https://www.crazygames.com/game/smash-karts |
| Shell Shockers | Gamepad | https://shellshock.io |
| Drift Hunters | Wheel or Gyro | https://www.crazygames.com/game/drift-hunters |
| Madalin Stunt Cars 2 | Wheel or Gyro | https://poki.com/en/g/madalin-stunt-cars-2 |

For two-pad games, connect both phones, confirm gamepad-tester shows two controllers, then press **A** on each phone if the game waits for players to join.

---

## Workspace scripts

```powershell
pnpm.cmd install
pnpm.cmd dev
pnpm.cmd build
pnpm.cmd typecheck
pnpm.cmd --filter @gesturedock/phone apk:debug
```

| Path | Contents |
|---|---|
| `apps/desktop` | Electron host |
| `apps/phone` | Controller UI and Android project |
| `packages/protocol` | Shared protocol |
| `infra/aws` | Room relay stack |
| `addons/gesturedock_blender` | Blender addon |

More relay notes: [`infra/aws/README.md`](infra/aws/README.md) and [`infra/aws/DEPLOYED.md`](infra/aws/DEPLOYED.md).

---

## Troubleshooting

| What you see | What to do |
|---|---|
| Game says no gamepad | Install ViGEmBus, restart the desktop, confirm the panel says ViGEm, test gamepad-tester.com. |
| Phone says the desktop is not in this room | Enter the code currently on the PC. Restarting the desktop or **New code** changes it. |
| Cloud room unreachable | Desktop must be open and **Cloud linked**. Then retry with that code. |
| Connection lost, retrying | Confirm the desktop is running, the code matches, and the phone is on the same Wi‑Fi for LAN. For the APK on LAN, scan the QR so the app uses `ws://…:47832`. |
| Second phone rejected | P1 and P2 are both taken. Disconnect one phone, or switch slot in Settings. |
| Both phones act as Player 1 | Confirm the desktop shows P1 and P2, and that gamepad-tester lists two pads. Press **A** on each pad in the game. |
| Desktop lights up, racer ignores gas | Use **Wheel** or **Gyro**, click the game, and use Player 1 for keyboard racers (`W` `S` `Space` `N`). |
| APK cannot use the LAN socket | Stay on the PC Wi‑Fi, scan the desktop QR again, or type the PC LAN IP. |
| iOS sensors stay off | Open the HTTPS QR, trust the certificate, tap **Enable sensors**. |
| Blender object does not move | Calibrate on the phone, press Start in the addon, and keep the desktop running so `/orient` is up. |
| `pnpm` fails in PowerShell | Run `pnpm.cmd`. |

---

## License

Private project source. ViGEm and game trademarks belong to their owners.
