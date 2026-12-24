import { readFileSync } from "node:fs";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { describe, expect, it, vi } from "vitest";
import { createStore, STATUS_INDEX_NAME, VIDEO_STATUS } from "../src/lib/dynamoStore.js";

describe("dynamoStore", () => {
  it("markProcessedで動画IDをCOMPLETED状態としてテーブルへ書き込む", async () => {
    const client = { send: vi.fn().mockResolvedValue({}) };
    const store = createStore("table", { client });

    await store.markProcessed("v1");

    expect(client.send).toHaveBeenCalledTimes(1);
    const command = client.send.mock.calls[0][0];
    expect(command.input.TableName).toBe("table");
    expect(command.input.Item.videoId).toBe("v1");
    expect(command.input.Item.status).toBe(VIDEO_STATUS.COMPLETED);
  });

  it("setStatusで任意の状態・付加情報を書き込む", async () => {
    const client = { send: vi.fn().mockResolvedValue({}) };
    const store = createStore("table", { client });

    await store.setStatus("v1", VIDEO_STATUS.FAILED, { retryCount: 2 });

    const command = client.send.mock.calls[0][0];
    expect(command.input.Item).toMatchObject({
      videoId: "v1",
      status: VIDEO_STATUS.FAILED,
      retryCount: 2,
    });
  });

  it("getStatusで動画の状態を取得する", async () => {
    const client = {
      send: vi.fn().mockResolvedValue({ Item: { videoId: "v1", status: VIDEO_STATUS.PENDING } }),
    };
    const store = createStore("table", { client });

    const item = await store.getStatus("v1");

    expect(item).toEqual({ videoId: "v1", status: VIDEO_STATUS.PENDING });
  });

  it("loadByStatusでページネーションしながら指定状態の動画を読み込む", async () => {
    const client = {
      send: vi
        .fn()
        .mockResolvedValueOnce({
          Items: [{ videoId: "v1", status: VIDEO_STATUS.PENDING }],
          LastEvaluatedKey: { videoId: "v1" },
        })
        .mockResolvedValueOnce({ Items: [{ videoId: "v2", status: VIDEO_STATUS.PENDING }] }),
    };
    const store = createStore("table", { client });

    const items = await store.loadByStatus(VIDEO_STATUS.PENDING);

    expect(items.map((i) => i.videoId)).toEqual(["v1", "v2"]);
    expect(client.send).toHaveBeenCalledTimes(2);
    expect(client.send.mock.calls[1][0].input.ExclusiveStartKey).toEqual({ videoId: "v1" });
  });

  it("loadByStatusは全件Scanではなく、statusのGSIへのQueryで読み込む（issue #206）", async () => {
    const client = { send: vi.fn().mockResolvedValue({ Items: [] }) };
    const store = createStore("table", { client });

    await store.loadByStatus(VIDEO_STATUS.FAILED);

    const command = client.send.mock.calls[0][0];
    expect(command).toBeInstanceOf(QueryCommand);
    expect(command.input).toMatchObject({
      TableName: "table",
      IndexName: STATUS_INDEX_NAME,
      KeyConditionExpression: "#s = :status",
      ExpressionAttributeNames: { "#s": "status" },
      ExpressionAttributeValues: { ":status": VIDEO_STATUS.FAILED },
    });
  });

  // クライアントをモックするテストでは、インデックス名の食い違いを検知できないため、
  // テーブル定義・IAMの両方に同じ名前があることを確認する。
  it("GSIの名前が、serverless.ymlのテーブル定義とIAMの両方と一致する", () => {
    const yml = readFileSync(new URL("../serverless.yml", import.meta.url), "utf8");

    expect(yml).toContain(`- IndexName: ${STATUS_INDEX_NAME}\n`);
    expect(yml).toContain(`!Join ["/", [!GetAtt ProcessedVideosTable.Arn, index, ${STATUS_INDEX_NAME}]]`);
  });
});
