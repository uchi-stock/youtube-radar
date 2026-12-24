import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand, PutCommand, GetCommand } from "@aws-sdk/lib-dynamodb";

// 動画単位のTranscript処理状態。
export const VIDEO_STATUS = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  COMPLETED: "COMPLETED",
  TRANSCRIPT_NOT_FOUND: "TRANSCRIPT_NOT_FOUND",
  FAILED: "FAILED",
};

// 状態別の一覧を、全件Scanせずに読むためのGSI（issue #206）。定義はserverless.yml。
// パーティションキーはstatus、ソートキーはupdatedAt（古い順に返る）。
// statusが無い旧レコードはGSIに載らないが、状態別の一覧の対象外なので影響しない。
export const STATUS_INDEX_NAME = "status-updatedAt-index";

export function createStore(tableName, { client = DynamoDBDocumentClient.from(new DynamoDBClient({})) } = {}) {
  async function setStatus(videoId, status, extra = {}) {
    await client.send(
      new PutCommand({
        TableName: tableName,
        Item: { videoId, status, updatedAt: new Date().toISOString(), ...extra },
      }),
    );
  }

  return {
    // 後方互換のため維持。内部的にはCOMPLETED状態の書き込みに委譲する。
    async markProcessed(videoId) {
      await setStatus(videoId, VIDEO_STATUS.COMPLETED);
    },

    async setStatus(videoId, status, extra = {}) {
      await setStatus(videoId, status, extra);
    },

    async getStatus(videoId) {
      const { Item } = await client.send(new GetCommand({ TableName: tableName, Key: { videoId } }));
      return Item;
    },

    async loadByStatus(status) {
      const items = [];
      let ExclusiveStartKey;
      do {
        const { Items, LastEvaluatedKey } = await client.send(
          new QueryCommand({
            TableName: tableName,
            IndexName: STATUS_INDEX_NAME,
            KeyConditionExpression: "#s = :status",
            ExpressionAttributeNames: { "#s": "status" },
            ExpressionAttributeValues: { ":status": status },
            ExclusiveStartKey,
          }),
        );
        items.push(...(Items ?? []));
        ExclusiveStartKey = LastEvaluatedKey;
      } while (ExclusiveStartKey);
      return items;
    },
  };
}
