# Live deployment — why it exists

AWS is **not** required for same‑Wi‑Fi play (use the desktop LAN QR).

It **is** justified when phones cannot use the PC’s local bridge: judges on another network, mobile data, or public HTTPS without trusting a LAN self‑signed cert.

| Piece | Necessity |
|-------|-----------|
| Amplify phone UI | Public HTTPS controller (iOS sensors + shareable link) |
| API Gateway WebSocket + Lambda + DynamoDB | Room join + pad relay so Amplify phones reach the desktop |
| Desktop Electron + ViGEm | Still on the PC — AWS never emulates gamepads |

## Live endpoints

| | |
|--|--|
| Amplify phone | https://main.duunjfmqs2wdv.amplifyapp.com |
| Cloud WebSocket | `wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod` |
| SAM stack | `gesturedock-rooms` (`us-east-1`) |

## How to use (cloud)

1. Start GestureDock desktop — wait until pairing panel shows **Cloud room linked**.
2. Phone: open Amplify URL (or use cloud link from the panel).
3. Enter the same **room / pairing code**, pick P1/P2, Connect.
4. Pad frames: phone → AWS → desktop host → ViGEm.

## How to use (LAN — preferred when possible)

Scan the **LAN** QR on the desktop (`https://PC:47831`). No AWS in the path.

## Redeploy

```bash
cd infra/aws
sam build && sam deploy
```

Phone UI (Windows zip must use `/` paths):

```powershell
$env:VITE_CLOUD_WS = "wss://luybaeccig.execute-api.us-east-1.amazonaws.com/prod"
pnpm --filter @gesturedock/phone build
# then Amplify create-deployment + upload zip (see prior scripts)
```
