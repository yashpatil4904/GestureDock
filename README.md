# GestureDock

GestureDock turns the phones people already own into wireless controllers for a Windows PC. On a winter evening, friends can start a co-op game without hunting for spare pads, cables, or a free seat on the same sofa. The phone sends sticks, buttons, triggers, wheel, steering, and tilt. The desktop host applies those frames to a virtual Xbox 360 pad through ViGEm, so the game sees a real controller.

Two phones join the same session as **Player 1** and **Player 2**. Each phone owns its own player slot, and the desktop plugs a separate ViGEm Xbox 360 target for that slot. P1 input updates pad 1, P2 input updates pad 2.

This is a [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter) project, built with AWS Builder Center. Same-room play stays on the local Wi-Fi. When a friend is in another room, on mobile data, or on a phone that cannot reach the PC, the session continues through AWS: Amplify hosts the phone controller, API Gateway keeps the sockets, Lambda joins and relays, DynamoDB stores the room, and S3 hosts the Windows installer a judge can run.

| Phone mode | What the PC receives |
|---|---|
| **Blender** | Active-object orientation for the Blender addon |
| **Gamepad** | Full Xbox-style pad: sticks, ABXY, d-pad, shoulders, triggers, Back/Start |
| **Wheel** | Steering on left stick X, gas/brake on RT/LT, handbrake and nitro |
| **Gyro (Tilt)** | Tilt steers; on-screen gas, brake, handbrake, and nitro |

Racing modes also inject keyboard keys for browser games that ignore pad triggers (`W` / `S` / `Space` / `N`, plus `A` / `D` in tilt). Those keys stay on **Player 1**, so a second phone does not double-tap the same keys.

---

## Live links

The Windows PC app is the host. The phone page drives a game while GestureDock is running on that PC.

| What | Link |
|---|---|
| Source | https://github.com/yashpatil4904/GestureDock |
| PC setup, portable app, ViGEmBus driver, Android APK, judge kit | https://gesturedock-phone-690788838329-us-east-1.s3.us-east-1.amazonaws.com/download/index.html |
| Android APK | https://gesturedock-phone-690788838329-us-east-1.s3.us-east-1.amazonaws.com/download/GestureDock-debug.apk |
| Phone controller (iPhone Safari and Android Chrome) | https://main.duunjfmqs2wdv.amplifyapp.com |
| AWS room WebSocket | `wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod` |
| Hackathon | https://www.wemakedevs.org/aws/winter |

The pairing code is created by the running PC app. It changes when the desktop restarts or when someone presses **New code**. Phones must use the code currently shown on that PC.

---

## Judge path, about five minutes

Judges can run this without cloning the repo. A Windows PC is required, because the virtual Xbox pads are created on that PC.

1. On the Windows PC, open the [download page](https://gesturedock-phone-690788838329-us-east-1.s3.us-east-1.amazonaws.com/download/index.html).
2. Install **ViGEmBus**, then run **GestureDock Setup**. If SmartScreen appears, choose **More info**, then **Run anyway**.
3. Open **GestureDock** and wait until the panel says **Cloud linked**. Copy the room code.
4. On an iPhone, open Safari at https://main.duunjfmqs2wdv.amplifyapp.com. On Android, open that same page in Chrome, or install the [APK](https://gesturedock-phone-690788838329-us-east-1.s3.us-east-1.amazonaws.com/download/GestureDock-debug.apk).
5. Enter the room code, leave **Player** on **Auto**, and tap **Connect**.
6. Choose **Gamepad**. Click the game window, then open https://gamepad-tester.com and move a stick.
7. Optional second player: connect a second phone with the same code. The desktop shows **P1** and **P2**, and gamepad-tester lists two controllers.

That path uses AWS end to end: the phone page is on Amplify, the room code joins through API Gateway and Lambda, and DynamoDB holds the player slots. The desktop still writes the pads locally.

---

## What judges look for

Winter Hacks scores five things. GestureDock is built to show each one.

| Criterion | How GestureDock answers it |
|---|---|
| **Idea and impact** | Winter evenings and festive co-op nights stall when nobody has a spare controller. GestureDock uses the phones already in the room, and a second phone becomes Player 2. |
| **Built on AWS** | Amplify, API Gateway WebSocket, Lambda, DynamoDB, S3, and SAM CLI. AWS is the path that lets a phone reach a home PC with no public address. |
| **Design and usability** | A judge installs the PC app from the download page, opens the phone link, and enters the code on screen. Modes are named Gamepad, Wheel, Gyro, and Blender. |
| **Execution** | The working loop is one phone, one virtual pad, and a live game or gamepad-tester. Two phones produce two pads. |
| **Demo video** | The three-minute recording shows the winter problem, a phone connecting, both pads, and where AWS fits. See [Demo video](#demo-video-under-3-minutes). |

---

## Which phone setup to use

| Phone | Same Wi-Fi as the PC | Another network, or the public demo |
|---|---|---|
| **iPhone** | Safari on the **iPhone sensors** HTTPS address printed on the PC: `https://<PC-LAN-IP>:47831/?code=<CODE>` | Safari on the Amplify page, then the room code |
| **Android browser** | Chrome on the LAN QR or `http://<PC-LAN-IP>:47832/?code=<CODE>` | Chrome on the Amplify page, then the room code |
| **Android app** | Scan the QR on the PC | Enter only the room code, with the desktop address left blank |

iPhone motion sensors work on an HTTPS page. The Amplify page and the PC HTTPS sensor address both qualify. The Android app is optional; Chrome is enough to play.

---

## Set up the Windows PC

1. Open the [PC download page](https://gesturedock-phone-690788838329-us-east-1.s3.us-east-1.amazonaws.com/download/index.html).
2. Install **ViGEmBus** once. This driver is what lets Windows see the virtual Xbox pads.
3. Run **GestureDock Setup**. If Windows SmartScreen appears, choose **More info**, then **Run anyway**. This build is unsigned.
4. Open **GestureDock**. Allow it through Windows Firewall if Windows asks. The window shows a QR code, the room code, the LAN address, the iPhone sensors address, and the cloud status.
5. Wait until the pairing panel shows **Cloud linked**. **Cloud wait** means the AWS room is still joining.
6. Click the game window once after a phone connects, so the game has focus.
7. Confirm the pad at [gamepad-tester.com](https://gamepad-tester.com). The desktop panel should show **vigem** or **vigem+keys**.

The portable app on the same page runs without the installer. The judge kit zip contains the setup, the driver, and a short start file. The Android APK is on the same download page.

The PC app stays open for the whole session. AWS carries phone input to that PC. The virtual pads are created on the PC, inside the Windows session where the game is running.

Windows needs to stay awake. A sleeping PC drops the room, and phones then report that the desktop is missing from that code.

---

## Set up an iPhone

iPhone players use Safari. Motion sensors on iOS work on an HTTPS page, and the player taps **Enable sensors** so Safari can show the permission prompt. There is no App Store build; Add to Home Screen is optional.

### iPhone on another network, or the fastest public demo

1. Start GestureDock on the PC and wait for **Cloud linked**.
2. On the iPhone, open Safari and go to https://main.duunjfmqs2wdv.amplifyapp.com
3. Enter the room code from the PC. The field is labeled **Room code**.
4. Leave **Player** on **Auto**, or pick **P1** / **P2**.
5. Tap **Connect**.
6. Tap **Enable sensors** and allow Motion & Orientation if Safari asks.
7. Choose **Gamepad**, **Wheel**, **Gyro**, or **Blender**.

This path uses the Amplify HTTPS page and the AWS room. The iPhone can stay on mobile data.

### iPhone on the same Wi-Fi, with motion sensors

1. On the PC panel, copy the address labeled **iPhone sensors**. It looks like `https://<PC-LAN-IP>:47831/?code=<CODE>`.
2. Open that address in Safari.
3. If Safari warns about the certificate, open the details and continue. The certificate is created by the PC for this local session.
4. Connect, then tap **Enable sensors** and allow motion access.

The QR on the PC opens the plain HTTP LAN page. That page can still send buttons and sticks. iPhone tilt, Blender orientation, and Gyro steering need the HTTPS sensor address or the Amplify page.

### iPhone tips

- Use Safari. In-app browsers often block motion permission.
- Tap **Enable sensors** from the page itself. iOS shows the permission prompt only after that tap.
- For **Gyro**, hold the phone in landscape and tap **ZERO**. If iOS rotates the screen, the controller layout stays locked.
- Keep the Safari tab open while playing. iOS can suspend a background tab.
- Optional: Share → **Add to Home Screen**, then open GestureDock from the icon so the page has more room.
- Lock the screen rotation if a mode should stay in one orientation. Gyro already keeps a landscape layout.

---

## Set up an Android phone

Android can play in Chrome with no install. The APK is optional and keeps the session awake if the screen turns off.

### Android browser, same Wi-Fi

1. Put the phone and the PC on the same Wi-Fi.
2. Scan the QR on the GestureDock window, or open the LAN address printed under the QR: `http://<PC-LAN-IP>:47832/?code=<CODE>`.
3. Tap **Connect** if the page does not join by itself.
4. Choose a mode and play.

This path talks straight to the PC. It is the lowest-latency option for Android.

### Android browser, another network

1. Start GestureDock on the PC and wait for **Cloud linked**.
2. Open Chrome and go to https://main.duunjfmqs2wdv.amplifyapp.com
3. Enter the room code from the PC and tap **Connect**.
4. Allow motion access if the page asks. Chrome may also ask for camera access if you tap **Scan QR**.

### Android app

Download the APK:

https://gesturedock-phone-690788838329-us-east-1.s3.us-east-1.amazonaws.com/download/GestureDock-debug.apk

The same file is on the [download page](https://gesturedock-phone-690788838329-us-east-1.s3.us-east-1.amazonaws.com/download/index.html). To rebuild it from the repo:

```powershell
pnpm.cmd --filter @gesturedock/phone apk:debug
```

1. On the phone, allow installs from the browser or Files app when Android asks.
2. Open the APK and install **GestureDock**.
3. Allow **Camera** so the app can scan the PC QR.
4. Allow **Notifications**. The app uses a foreground notification to keep the controller session alive.
5. Set battery usage to **Unrestricted** if the session should survive the screen turning off.
6. Same Wi-Fi: tap **Scan QR** and scan the desktop QR. The app connects to `ws://<PC-LAN-IP>:47832/bridge`.
7. Another network: leave **PC LAN IP** blank, enter only the room code, and tap **Connect**. The PC must show **Cloud linked**.

**Disconnect** in the phone settings ends the session.

If Play Protect warns about an unknown debug build, choose to install anyway. This APK is the debug build published for the demo.

---

## Two players

1. Start GestureDock and wait for the room code.
2. Phone A connects and takes **P1**, or **Auto**.
3. Phone B connects with the same code and takes **P2**, or **Auto**.
4. The desktop plugs the second Xbox 360 pad when P2 joins.
5. Open [gamepad-tester.com](https://gamepad-tester.com) and confirm two controllers.
6. In the game, press **A** on each phone if the title asks each player to join.
7. Settings on the phone can switch slot if the other slot is free.

An iPhone and an Android phone can share one session. Both phones can use LAN, both can use the cloud room, or they can mix. Both must use the current code, and the desktop host must stay open.

---

## Where AWS fits

Winter Hacks asks for a working project on AWS, and asks the demo to show where AWS fits. Using an AWS service or an AWS open-source tool is required to win a prize. GestureDock uses AWS for the parts a home PC cannot publish by itself: a public HTTPS phone page, a meeting point for phones that cannot reach `192.168.x.x`, and a download page for the Windows host and the Android APK.

```text
iPhone Safari / Android Chrome / Android app
        |  room code + pad_state + playerSlot
        v
Amplify HTTPS phone UI          ap-south-1
        |
API Gateway WebSocket           us-east-1
        |
Lambda join + relay             DynamoDB room members, slots, TTL
        |
Desktop host on the Windows PC
        |
ViGEm Xbox 360 pad for slot 1
ViGEm Xbox 360 pad for slot 2
        |
Windows / the game

Same Wi-Fi phones can use the LAN bridge on the PC:
HTTP :47832 for the phone page and the Android app socket
HTTPS :47831 for iPhone motion sensors

S3 hosts the Windows setup, the portable app, the ViGEmBus driver,
the Android APK, the download page, and the judge kit.
SAM CLI builds and deploys the room stack.
```

| AWS piece | What it does in GestureDock |
|---|---|
| **Amplify Hosting** (`ap-south-1`) | Serves the phone controller over public HTTPS. iPhone sensors work on this origin, and a player can open the link without installing the repo. |
| **API Gateway WebSocket** (`us-east-1`) | Keeps a live socket from each phone and from the desktop. A home PC has no public address, so the phones and the PC meet at this API. |
| **Lambda** | `Connect` records a new socket. `Default` accepts `join` and `relay`. `Disconnect` frees the slot and tells the room who left. A controller join succeeds only while the desktop host is in that room. |
| **DynamoDB** | Stores room members, connection ids, and player slots. On-demand billing fits a demo. TTL removes stale rows so a dropped phone does not keep a pad reserved. |
| **S3** (`us-east-1`) | Hosts the download page, the Windows installers, the driver, the Android APK, and the judge kit a judge can run without cloning the repo. |
| **SAM CLI** | Builds and deploys the WebSocket API, the three Lambdas, IAM, and the table as stack `gesturedock-rooms`. |

Same-Wi-Fi play uses the LAN bridge, so both pads stay at the local send rate. The AWS path is the one that makes the project usable when the phone and the PC are on different networks, and it is the path a judge can open from a phone browser with only the room code.

### Why this architecture keeps two gamepads fluent

A gamepad stream is a continuous state update, about 50 times a second per phone. Two phones means two independent streams. The design keeps those streams separate from the phone all the way to XInput.

1. **Each phone is assigned a player slot (`1` or `2`).** The pairing handshake returns that slot. Every `pad_state` frame carries `playerSlot`, so the desktop always knows which virtual pad to update.
2. **The desktop owns one ViGEm Xbox 360 target per slot.** Windows and games enumerate those as distinct XInput controllers. Co-op titles can then put phone A on Player 1 and phone B on Player 2.
3. **Player 2’s virtual pad is plugged when the second phone joins.** Xbox and Game Pass often collapse two pads that appear at the same instant into a single player. Plugging P1 at startup, then P2 on the second join, gives Windows time to assign a second XInput index.
4. **LAN WebSocket is the primary path.** On the same Wi-Fi the phone talks straight to the PC. Both pads stay at the local send rate, and the frames stay on the local network.
5. **The cloud path is a room relay, and the virtual pads stay on the PC.** AWS carries the same `pad_state` messages when the phone cannot reach the LAN bridge. The desktop host still writes ViGEm locally. Because the relay forwards by room and the desktop applies frames by slot, two cloud phones still drive two pads.
6. **Cloud sends are paced, and the desktop keeps the newest frame per slot.** Each phone caps cloud traffic at one frame every 50 ms, with an immediate send when a button, stick, or trigger changes. API Gateway and Lambda can deliver frames out of order, so the desktop drops a stale timestamp for that slot only. P1 and P2 each keep their own newest frame, which is what makes both pads feel continuous over the relay.
7. **Lambda memory is 512 MB.** Two phones relaying pad frames at the cloud rate need headroom. At 128 MB the relay slowed down and dropped connections; 512 MB keeps join and relay latency short enough for live sticks and buttons.
8. **A controller join succeeds only while the desktop host is in that room.** The phone then knows the PC is actually listening. A stale code is rejected, and the game receives input only from a live host.

The same pairing code is the LAN code and the cloud room id. One code on the desktop is enough for either path, and both phones use that code to land in the same two-slot session.

---

## Demo video, under 3 minutes

Winter Hacks has no live judging round. The submission is the repo, the writeup, and a recorded demo under three minutes. The video should show what GestureDock does, who it is for, and where AWS fits.

| Time | Show |
|---|---|
| 0:00–0:25 | The winter problem: friends want a co-op game on a cold evening, and nobody has spare controllers. GestureDock turns phones into P1 and P2. |
| 0:25–0:50 | Open the PC download page, start GestureDock, show the QR and the room code. Point at **Cloud linked**. |
| 0:50–1:25 | iPhone Safari or Android opens the Amplify link, enters the code, connects, and plays Gamepad. Open gamepad-tester and show the virtual pad moving. |
| 1:25–1:55 | Second phone joins as P2. An iPhone and an Android phone together make the cross-device point. Show both slots on the desktop and both pads on gamepad-tester. |
| 1:55–2:25 | Say the AWS path out loud: Amplify serves the phone page, API Gateway holds the sockets, Lambda joins the room and relays frames, DynamoDB stores the slots, S3 hosts the PC installer and the APK. |
| 2:25–2:50 | Same-Wi-Fi shot: scan the LAN QR on Android, or open the iPhone sensors address, and show the local path. |
| 2:50–3:00 | Close on the festive co-op result: two phones, one PC, and a game that starts without extra controllers. |

Record the phone and the PC screen in the same take if you can. Keep the room code readable. Speak the AWS names; the judges score the video.

### Submission checklist

Winter Hacks closes at midnight IST on Sunday, December 20, 2026. The form asks for the repo, a writeup, and a demo video under three minutes.

- Repo is public and this README is the setup writeup: https://github.com/yashpatil4904/GestureDock
- Writeup says who the project is for: friends who want to play together on a winter evening, using the phones they already have.
- Demo video is under three minutes and shows the working pads plus the AWS path.
- Live links in the writeup: PC download page, Amplify phone page, Android APK, and the repo.
- Student verification on AWS Builder Center is done, before or after submit. Verification is mandatory, and the profile should include a picture and a bio.

Suggested writeup lines:

> GestureDock lets friends play a winter co-op night with the phones they already have. One Windows PC runs the host. Each phone becomes a player. Same-room play uses the local Wi-Fi. When a player is on another network, Amplify, API Gateway, Lambda, and DynamoDB carry the controller to that PC, and S3 hosts the installer a judge can run.

---

## Phone modes

### Blender

1. Phone: **Blender** → **Enable sensors** → hold a neutral pose → **Calibrate**.
2. Blender: install `addons/gesturedock_blender`, enable **GestureDock Object Orient**.
3. Select an object → sidebar **GestureDock** → **Start**.

The calibrate pose is relative `(0, 0, 0)`. Tip maps to X, tilt to Y, twist to Z. The desktop publishes orientation at `http://127.0.0.1:47832/orient`.

On iPhone, open the Amplify page or the HTTPS sensor address before **Enable sensors**.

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

Hold the phone in landscape, tap **ZERO**, and tilt to steer. Tilt drives left stick X, and for Player 1, `A` / `D`. Gas and brake match Wheel. Gyro mode keeps a landscape layout; on iOS the UI counter-rotates if the viewport flips. iPhone Gyro needs the HTTPS sensor page or the Amplify page.

---

## Desktop panel

- **Armed** — phone input is sent to the virtual pad. Gamepad, Wheel, and Gyro arm automatically. **Ctrl+Shift+G** toggles arm.
- **P1 / P2** — which slots are live.
- **Output** — `vigem`, `vigem+keys`, `fallback-mouse-keys`, or `blender-object`.
- **Cloud linked** — the desktop host is in the AWS room for the current code. **Cloud wait** means the room is still joining.
- **Open on the phone** — the LAN address for the current code.
- **iPhone sensors** — the HTTPS LAN address for iOS motion.
- **Copy LAN** / **Copy cloud** — copies the local page or the Amplify link with the current code.
- **New code** — rotates the room. Phones already connected need the new code.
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

## Develop from the repo

Requirements: Node.js 20+, pnpm, and Windows for virtual gamepads.

```powershell
pnpm.cmd install
pnpm.cmd dev
```

1. Install the ViGEm bus driver once:

```powershell
winget install ViGEm.ViGEmBus
```

2. Electron opens with a QR code and a pairing code.
3. On the phone, scan the QR or enter that code, then **Connect**.

Dev ports stay fixed: phone UI `5174`, desktop renderer `5173`, LAN HTTPS/WSS `47831`, cleartext bridge `47832`.

Check the bridge:

```powershell
Invoke-RestMethod http://127.0.0.1:47832/health
```

`code` is the value phones must enter. `slots` shows whether P1 and P2 are taken. `clientCount` is the number of paired phones on the LAN bridge.

Production build of the workspace:

```powershell
pnpm.cmd build
```

Windows installer, from `apps/desktop` after the phone UI and desktop app are built:

```powershell
pnpm.cmd --filter @gesturedock/desktop dist
```

Output goes to `apps/desktop/release`: `GestureDock-Setup-0.1.0.exe` and `GestureDock-Portable-0.1.0.exe`.

### Android app build

The debug APK needs the Android SDK (`ANDROID_HOME` or `%LOCALAPPDATA%\Android\Sdk`) and a JDK. The build script uses the Android Studio JBR when it is installed.

```powershell
pnpm.cmd --filter @gesturedock/phone apk:debug
```

Output:

- `apps/phone/dist-apk/GestureDock-debug.apk`
- Gradle output: `apps/phone/android/app/build/outputs/apk/debug/app-debug.apk`

### Deploy the AWS room relay

This stack is the off-LAN meeting point. The desktop app still creates the virtual pads.

Prerequisites: AWS CLI credentials for the account, and AWS SAM CLI.

```powershell
cd infra/aws
npm install --prefix src
sam.cmd build
sam.cmd deploy
```

`infra/aws/samconfig.toml` deploys stack `gesturedock-rooms` to `us-east-1` with stage `prod`. The WebSocket URL is the stack output `WebSocketURL`.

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

### Deploy the Amplify phone UI

Amplify hosts the controller as public HTTPS. The desktop cloud link points at:

`https://main.duunjfmqs2wdv.amplifyapp.com/?code=<CODE>`

Build the phone UI with the room WebSocket baked in:

```powershell
$env:VITE_CLOUD_WS = "wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod"
pnpm.cmd --filter @gesturedock/phone build
```

Zip `apps/phone/dist` so paths inside the zip use `/`. Upload that zip as an Amplify deployment for app `duunjfmqs2wdv`, branch `main`, region `ap-south-1`. After the deploy finishes, open the Amplify URL, enter the code from a running desktop, and connect.

A phone UI change is live on LAN as soon as the desktop serves the new build. A newly built APK picks it up after reinstall. The Amplify site changes after this upload.

### What has to be running

| Audience | What must be running |
|---|---|
| Same room, same Wi-Fi | Desktop app and ViGEm. Phones use the LAN QR, the iPhone sensors address, the Android app, or the phone browser. |
| Phone on mobile data or another network | Desktop app and ViGEm, desktop **Cloud linked**, AWS stack, and the Amplify page or the Android app with the room code. |
| Judge installing the PC host | ViGEmBus, then GestureDock Setup from the S3 download page. |
| New phone UI on the public link | Rebuild and upload the Amplify zip. |
| New phone UI on the APK | Rebuild, re-upload, and reinstall the APK. |

---

## Workspace scripts

```powershell
pnpm.cmd install
pnpm.cmd dev
pnpm.cmd build
pnpm.cmd typecheck
pnpm.cmd --filter @gesturedock/phone apk:debug
pnpm.cmd --filter @gesturedock/desktop dist
```

| Path | Contents |
|---|---|
| `apps/desktop` | Electron host and Windows installer config |
| `apps/phone` | Controller UI and Android project |
| `packages/protocol` | Shared protocol |
| `infra/aws` | Room relay stack |
| `addons/gesturedock_blender` | Blender addon |

More relay notes: [`infra/aws/README.md`](infra/aws/README.md) and [`infra/aws/DEPLOYED.md`](infra/aws/DEPLOYED.md).

---

## Troubleshooting

| What you see | What to do |
|---|---|
| Game says no gamepad | Install ViGEmBus, restart GestureDock, confirm the panel says ViGEm, test gamepad-tester.com. |
| Phone says the site cannot be reached | Use the LAN IP and code currently printed on the PC. The PC address changes when Wi-Fi reconnects. Stay on the same Wi-Fi, and allow GestureDock through Windows Firewall. |
| Phone says the desktop is not in this room | Enter the code currently on the PC. Restarting the desktop or **New code** changes it. |
| Cloud room unreachable | Desktop must be open and **Cloud linked**. Then retry with that code. |
| Panel stays on **Cloud wait** | Leave GestureDock open and check the PC internet connection. The room joins AWS after the window starts. |
| Connection lost, retrying | Confirm the desktop is running and the code matches. For same-Wi-Fi play, stay on the PC Wi-Fi. For the APK on LAN, scan the QR so the app uses `ws://…:47832`. |
| Second phone rejected | P1 and P2 are both taken. Disconnect one phone, or switch slot in Settings. |
| Both phones act as Player 1 | Confirm the desktop shows P1 and P2, and that gamepad-tester lists two pads. Press **A** on each pad in the game. |
| Desktop lights up, racer ignores gas | Use **Wheel** or **Gyro**, click the game, and use Player 1 for keyboard racers (`W` `S` `Space` `N`). |
| APK cannot use the LAN socket | Stay on the PC Wi-Fi, scan the desktop QR again, or type the PC LAN IP. |
| iPhone sensors stay off | Open the Amplify HTTPS page or the desktop HTTPS sensor address, tap **Enable sensors**, and allow Motion & Orientation in Safari. The HTTP QR page is for buttons and sticks. |
| Android camera cannot scan | Allow Camera for GestureDock or Chrome, then scan the QR on the PC. |
| Android install blocked | Allow installs from the browser or Files, and confirm Play Protect if it asks about the debug APK. |
| Blender object does not move | Calibrate on the phone, press Start in the addon, and keep the desktop running so `/orient` is up. |
| SmartScreen blocks the PC setup | Choose **More info**, then **Run anyway**. |
| `pnpm` fails in PowerShell | Run `pnpm.cmd`. |

---

## License

Source for this hackathon project lives in this repository. ViGEm and game trademarks belong to their owners.
