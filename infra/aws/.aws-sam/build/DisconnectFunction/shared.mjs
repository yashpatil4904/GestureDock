import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";

export const TABLE = process.env.TABLE_NAME;
export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const ROOM_TTL_SECONDS = 60 * 60 * 6; // 6h

export function roomPk(room) {
  return `ROOM#${String(room).trim().toUpperCase()}`;
}

export function connSk(connectionId) {
  return `CONN#${connectionId}`;
}

export async function putConnection({ room, connectionId, role, playerSlot, deviceId }) {
  forgetRoom(room);
  const ttl = Math.floor(Date.now() / 1000) + ROOM_TTL_SECONDS;
  await ddb.send(
    new PutCommand({
      TableName: TABLE,
      Item: {
        pk: roomPk(room),
        sk: connSk(connectionId),
        connectionId,
        room: String(room).trim().toUpperCase(),
        role: role === "host" ? "host" : "controller",
        playerSlot: playerSlot === 2 ? 2 : playerSlot === 1 ? 1 : null,
        deviceId: deviceId ?? "",
        ttl,
      },
    }),
  );
}

export async function deleteConnection(room, connectionId) {
  if (!room) return;
  forgetRoom(room);
  await ddb.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: { pk: roomPk(room), sk: connSk(connectionId) },
    }),
  );
}

const roomCache = new Map();
const ROOM_CACHE_MS = 750;

export function forgetRoom(room) {
  if (!room) return;
  roomCache.delete(roomPk(room));
}

export async function listRoom(room, { fresh = false } = {}) {
  const key = roomPk(room);
  const hit = roomCache.get(key);
  if (!fresh && hit && Date.now() - hit.at < ROOM_CACHE_MS) return hit.items;
  const res = await ddb.send(
    new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: "pk = :pk",
      ExpressionAttributeValues: { ":pk": key },
    }),
  );
  const items = res.Items ?? [];
  roomCache.set(key, { at: Date.now(), items });
  return items;
}

export function managementClient(event) {
  const domain = event.requestContext.domainName;
  const stage = event.requestContext.stage;
  return new ApiGatewayManagementApiClient({
    endpoint: `https://${domain}/${stage}`,
  });
}

export async function postJson(client, connectionId, payload) {
  await client.send(
    new PostToConnectionCommand({
      ConnectionId: connectionId,
      Data: Buffer.from(JSON.stringify(payload)),
    }),
  );
}

/** Post to a socket. A closed socket is a normal race, not a Lambda crash. */
export async function postJsonSafe(client, connectionId, payload) {
  try {
    await postJson(client, connectionId, payload);
    return true;
  } catch (err) {
    if (err?.$metadata?.httpStatusCode === 410) return false;
    throw err;
  }
}

export async function broadcast(client, room, fromConnectionId, payload) {
  const members = await listRoom(room);
  await Promise.all(
    members.map(async (m) => {
      if (m.connectionId === fromConnectionId) return;
      try {
        await postJson(client, m.connectionId, payload);
      } catch (err) {
        if (err?.$metadata?.httpStatusCode === 410) {
          await deleteConnection(room, m.connectionId);
        }
      }
    }),
  );
}
