# GestureDock cloud rooms (AWS)

## Necessity

| Constraint | Use |
|------------|-----|
| Phone + PC on same Wi‑Fi | **LAN bridge only** — do not use this stack |
| Phone off-LAN, mobile data, or public HTTPS without LAN cert trust | **This stack** |

Amplify alone is not a product. Amplify + this relay + desktop `CloudHost` is the coherent path.

## Architecture

- **Amplify** — phone UI (HTTPS / iOS sensors)
- **API Gateway WebSocket** + **Lambda** + **DynamoDB** — room membership + message relay
- **Desktop** — joins as `host`, applies `pad_state` to local ViGEm

## Deploy

```bash
cd infra/aws
npm install --prefix src
sam build
sam deploy
```

Live WebSocket: see [DEPLOYED.md](./DEPLOYED.md).

### Client messages

```json
{ "action": "join", "room": "ABCD", "role": "controller", "playerSlot": 1, "deviceId": "…" }
{ "action": "join", "room": "ABCD", "role": "host" }
{ "action": "relay", "room": "ABCD", "message": { "type": "pad_state", "…": "…" } }
```

On controller disconnect, peers receive `{ "type": "peer_left", "playerSlot": 1 }`.
