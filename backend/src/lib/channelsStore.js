import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand, BatchWriteCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";

// 登録チャンネル一覧の永続化。テーブルはuserEmail（パーティションキー）＋channelId（ソートキー）の複合キー。
// ユーザーは自分自身の行にしか書き込まない設計にしているため、書き込み時に他ユーザーとの照合は不要。
// discover Lambda（新着検知）は全ユーザー分をScanし、channelIdで重複排除した和集合を対象にする。
// DynamoDB BatchWriteCommandの1リクエストあたりの上限件数。
const BATCH_WRITE_MAX_ITEMS = 25;
// 未処理分（UnprocessedItems）の再送試行回数の上限。
const BATCH_WRITE_MAX_ATTEMPTS = 3;

export function createChannelsStore(tableName, { client = DynamoDBDocumentClient.from(new DynamoDBClient({})) } = {}) {
  async function loadChannelsForUser(userEmail) {
    const channels = [];
    let ExclusiveStartKey;
    do {
      const { Items, LastEvaluatedKey } = await client.send(
        new QueryCommand({
          TableName: tableName,
          KeyConditionExpression: "userEmail = :userEmail",
          ExpressionAttributeValues: { ":userEmail": userEmail },
          ExclusiveStartKey,
        }),
      );
      channels.push(...(Items ?? []));
      ExclusiveStartKey = LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return channels;
  }

  async function loadAllChannels() {
    const items = [];
    let ExclusiveStartKey;
    do {
      const { Items, LastEvaluatedKey } = await client.send(
        new ScanCommand({ TableName: tableName, ExclusiveStartKey }),
      );
      items.push(...(Items ?? []));
      ExclusiveStartKey = LastEvaluatedKey;
    } while (ExclusiveStartKey);

    const byChannelId = new Map();
    for (const item of items) {
      byChannelId.set(item.channelId, item);
    }
    return [...byChannelId.values()];
  }

  return {
    loadAllChannels,

    // 渡されたチャンネル一覧でuserEmailの永続化内容を置き換える（一覧に無くなったチャンネルは削除する）。
    // 逐次Put/Deleteだと登録数が多いユーザーでLambdaタイムアウトに抵触しうるため、
    // BatchWriteCommand（最大25件/リクエスト）へまとめる（issue #205）。
    async saveChannels(userEmail, channels) {
      const existing = await loadChannelsForUser(userEmail);
      // BatchWriteは同一キーへの複数操作を拒否するため、channelIdで重複排除する
      const uniqueChannels = [...new Map(channels.map((channel) => [channel.channelId, channel])).values()];
      const newIds = new Set(uniqueChannels.map((channel) => channel.channelId));
      const updatedAt = new Date().toISOString();

      const requests = [
        ...uniqueChannels.map((channel) => ({
          PutRequest: { Item: { ...channel, userEmail, updatedAt } },
        })),
        ...existing
          .filter((channel) => !newIds.has(channel.channelId))
          .map((channel) => ({
            DeleteRequest: { Key: { userEmail, channelId: channel.channelId } },
          })),
      ];

      for (let i = 0; i < requests.length; i += BATCH_WRITE_MAX_ITEMS) {
        let pending = requests.slice(i, i + BATCH_WRITE_MAX_ITEMS);
        // スループット超過等で未処理分が返ることがあるため、残りを再送する。
        // 無限ループを避けるため試行回数に上限を設け、残れば例外にする。
        let attempt = 0;
        while (pending.length > 0) {
          attempt += 1;
          if (attempt > BATCH_WRITE_MAX_ATTEMPTS) {
            throw new Error(`BatchWriteの未処理分が残りました（${pending.length}件）`);
          }
          const { UnprocessedItems } = await client.send(
            new BatchWriteCommand({ RequestItems: { [tableName]: pending } }),
          );
          pending = UnprocessedItems?.[tableName] ?? [];
        }
      }
    },
  };
}
