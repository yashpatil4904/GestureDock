import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";

const TABLE = process.env.TABLE_NAME;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(event) {
  const connectionId = event.requestContext.connectionId;
  const domain = event.requestContext.domainName;
  const stage = event.requestContext.stage;

  await ddb.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: { pk: `PENDING#${connectionId}`, sk: "META" },
    }),
  );

  const meta = await ddb.send(
    new GetCommand({
      TableName: TABLE,
      Key: { pk: `CONNMAP#${connectionId}`, sk: "ROOM" },
    }),
  );
  const room = meta.Item?.room;
  if (!room) {
    return { statusCode: 200, body: "gone" };
  }

  const member = await ddb.send(
    new GetCommand({
      TableName: TABLE,
      Key: { pk: `ROOM#${room}`, sk: `CONN#${connectionId}` },
    }),
  );
  const playerSlot = member.Item?.playerSlot;
  const role = member.Item?.role;

  await ddb.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: { pk: `ROOM#${room}`, sk: `CONN#${connectionId}` },
    }),
  );
  await ddb.send(
    new DeleteCommand({
      TableName: TABLE,
      Key: { pk: `CONNMAP#${connectionId}`, sk: "ROOM" },
    }),
  );

  if (role === "host") {
    const peers = await ddb.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": `ROOM#${room}` },
      }),
    );
    const client = new ApiGatewayManagementApiClient({
      endpoint: `https://${domain}/${stage}`,
    });
    const payload = Buffer.from(
      JSON.stringify({
        type: "host_left",
        reason: "Desktop left the room — reconnect",
        room,
      }),
    );
    await Promise.all(
      (peers.Items ?? []).map(async (m) => {
        try {
          await client.send(
            new PostToConnectionCommand({
              ConnectionId: m.connectionId,
              Data: payload,
            }),
          );
        } catch (err) {
          if (err?.$metadata?.httpStatusCode === 410) {
            await ddb.send(
              new DeleteCommand({
                TableName: TABLE,
                Key: { pk: `ROOM#${room}`, sk: `CONN#${m.connectionId}` },
              }),
            );
          }
        }
      }),
    );
  }

  if (role === "controller" && (playerSlot === 1 || playerSlot === 2)) {
    const peers = await ddb.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": `ROOM#${room}` },
      }),
    );
    const slotStillHeld = (peers.Items ?? []).some(
      (m) =>
        m.connectionId !== connectionId &&
        m.role === "controller" &&
        m.playerSlot === playerSlot,
    );
    if (slotStillHeld) {
      return { statusCode: 200, body: "replaced" };
    }
    const client = new ApiGatewayManagementApiClient({
      endpoint: `https://${domain}/${stage}`,
    });
    const payload = Buffer.from(
      JSON.stringify({ type: "peer_left", playerSlot, room }),
    );
    await Promise.all(
      (peers.Items ?? []).map(async (m) => {
        try {
          await client.send(
            new PostToConnectionCommand({
              ConnectionId: m.connectionId,
              Data: payload,
            }),
          );
        } catch (err) {
          if (err?.$metadata?.httpStatusCode === 410) {
            await ddb.send(
              new DeleteCommand({
                TableName: TABLE,
                Key: { pk: `ROOM#${room}`, sk: `CONN#${m.connectionId}` },
              }),
            );
          }
        }
      }),
    );
  }

  return { statusCode: 200, body: "gone" };
}
