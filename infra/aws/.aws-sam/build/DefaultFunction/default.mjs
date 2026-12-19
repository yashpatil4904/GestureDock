import {
  broadcast,
  deleteConnection,
  listRoom,
  managementClient,
  postJson,
  postJsonSafe,
  putConnection,
  ddb,
  TABLE,
} from "./shared.mjs";
import { DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

function parseBody(event) {
  try {
    return JSON.parse(event.body || "{}");
  } catch {
    return {};
  }
}

/**
 * join  — { action:"join", room, role, playerSlot?, deviceId? }
 * relay — { action:"relay", room, message }  (forwards protocol JSON to peers)
 */
export async function handler(event) {
  const connectionId = event.requestContext.connectionId;
  const body = parseBody(event);
  const action = body.action || event.requestContext.routeKey;
  const client = managementClient(event);

  if (action === "join") {
    const room = String(body.room || "").trim().toUpperCase();
    if (!room || room.length < 4) {
      await postJsonSafe(client, connectionId, {
        type: "hello_ack",
        ok: false,
        reason: "room code required (4+ chars)",
      });
      return { statusCode: 400, body: "bad room" };
    }

    const role = body.role === "host" ? "host" : "controller";
    let playerSlot = body.playerSlot === 2 ? 2 : body.playerSlot === 1 ? 1 : null;

    const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    let members = await liveMembers(client, room, await listRoom(room, { fresh: true }));

    // The same phone or desktop rejoining must replace its old socket.
    // Otherwise a half-closed session keeps the slot and the retry looks unreachable.
    if (deviceId) {
      const stale = members.filter(
        (m) => m.deviceId === deviceId && m.connectionId !== connectionId && m.role === role,
      );
      for (const member of stale) {
        if (
          role === "controller" &&
          !playerSlot &&
          (member.playerSlot === 1 || member.playerSlot === 2)
        ) {
          playerSlot = member.playerSlot;
        }
        await deleteConnection(room, member.connectionId);
        await ddb.send(
          new DeleteCommand({
            TableName: TABLE,
            Key: { pk: `CONNMAP#${member.connectionId}`, sk: "ROOM" },
          }),
        );
      }
      if (stale.length) {
        members = members.filter((m) => !stale.some((old) => old.connectionId === m.connectionId));
      }
    }

    const controllers = members.filter((m) => m.role === "controller");
    const taken = { 1: false, 2: false };
    for (const m of controllers) {
      if (m.playerSlot === 1 || m.playerSlot === 2) taken[m.playerSlot] = true;
    }

    if (role === "controller" && !members.some((m) => m.role === "host")) {
      await postJsonSafe(client, connectionId, {
        type: "hello_ack",
        ok: false,
        retry: true,
        reason: "Desktop is not in this room. Check the code on the PC.",
        slots: taken,
      });
      return { statusCode: 200, body: "no host" };
    }

    if (role === "controller") {
      if (playerSlot && taken[playerSlot]) {
        await postJsonSafe(client, connectionId, {
          type: "hello_ack",
          ok: false,
          reason: `Player ${playerSlot} is taken`,
          slots: taken,
        });
        return { statusCode: 409, body: "slot taken" };
      }
      if (!playerSlot) {
        playerSlot = !taken[1] ? 1 : !taken[2] ? 2 : null;
      }
      if (!playerSlot) {
        await postJsonSafe(client, connectionId, {
          type: "hello_ack",
          ok: false,
          reason: "Both Player 1 and Player 2 are taken",
          slots: taken,
        });
        return { statusCode: 409, body: "full" };
      }
      taken[playerSlot] = true;
    }

    await putConnection({
      room,
      connectionId,
      role,
      playerSlot,
      deviceId,
    });

    // Reverse map for $disconnect
    await ddb.send(
      new PutCommand({
        TableName: TABLE,
        Item: {
          pk: `CONNMAP#${connectionId}`,
          sk: "ROOM",
          room,
          ttl: Math.floor(Date.now() / 1000) + 60 * 60 * 6,
        },
      }),
    );
    await ddb.send(
      new DeleteCommand({
        TableName: TABLE,
        Key: { pk: `PENDING#${connectionId}`, sk: "META" },
      }),
    );

    const delivered = await postJsonSafe(client, connectionId, {
      type: "hello_ack",
      ok: true,
      playerSlot: playerSlot ?? undefined,
      slots: taken,
      room,
    });
    if (!delivered) {
      await deleteConnection(room, connectionId);
      return { statusCode: 200, body: "gone" };
    }

    await broadcast(client, room, connectionId, {
      type: "status",
      linked: true,
      profileId: "cloud",
      clientCount: (await listRoom(room)).filter((m) => m.role === "controller").length,
      slots: taken,
    });

    return { statusCode: 200, body: "joined" };
  }

  if (action === "relay") {
    const room = String(body.room || "").trim().toUpperCase();
    if (!room || !body.message) {
      return { statusCode: 400, body: "room + message required" };
    }
    await broadcast(client, room, connectionId, body.message);
    return { statusCode: 200, body: "relayed" };
  }

  // Unknown — echo help
  await postJson(client, connectionId, {
    ok: false,
    hint: 'Send {"action":"join","room":"ABCD","role":"controller","playerSlot":1} or {"action":"relay","room":"ABCD","message":{...}}',
  });
  return { statusCode: 200, body: "ok" };
}

async function liveMembers(client, room, members) {
  const live = [];
  await Promise.all(
    members.map(async (member) => {
      try {
        await postJson(client, member.connectionId, { type: "presence" });
        live.push(member);
      } catch (err) {
        if (err?.$metadata?.httpStatusCode === 410) {
          await deleteConnection(room, member.connectionId);
          return;
        }
        live.push(member);
      }
    }),
  );
  return live;
}
