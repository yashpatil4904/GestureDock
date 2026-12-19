import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

const TABLE = process.env.TABLE_NAME;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

/**
 * $connect — stash connection stub until client sends { action: "join", room }.
 */
export async function handler(event) {
  const connectionId = event.requestContext.connectionId;
  const ttl = Math.floor(Date.now() / 1000) + 60 * 30;
  await ddb.send(
    new PutCommand({
      TableName: TABLE,
      Item: {
        pk: `PENDING#${connectionId}`,
        sk: "META",
        connectionId,
        ttl,
      },
    }),
  );
  return { statusCode: 200, body: "connected" };
}
