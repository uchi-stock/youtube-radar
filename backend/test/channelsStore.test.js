import { describe, expect, it, vi } from "vitest";
import { createChannelsStore } from "../src/lib/channelsStore.js";

describe("channelsStore", () => {
  it("ページネーションしながら全ユーザー分のチャンネル一覧を読み込み、channelIdで重複排除する", async () => {
    const client = {
      send: vi
        .fn()
        .mockResolvedValueOnce({
          Items: [{ userEmail: "a@example.com", channelId: "c1", name: "チャンネルA" }],
          LastEvaluatedKey: { userEmail: "a@example.com", channelId: "c1" },
        })
        .mockResolvedValueOnce({
          Items: [
            { userEmail: "a@example.com", channelId: "c2", name: "チャンネルB" },
            { userEmail: "b@example.com", channelId: "c1", name: "チャンネルA（重複）" },
          ],
        }),
    };
    const store = createChannelsStore("table", { client });

    const channels = await store.loadAllChannels();

    expect(channels.map((c) => c.channelId).sort()).toEqual(["c1", "c2"]);
    expect(client.send).toHaveBeenCalledTimes(2);
  });

  it("saveChannelsでuserEmailを付与して書き込む", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({ Items: [] }).mockResolvedValue({}),
    };
    const store = createChannelsStore("table", { client });

    await store.saveChannels("owner@example.com", [
      { channelId: "c1", name: "チャンネルA" },
      { channelId: "c2", name: "チャンネルB" },
    ]);

    const batchCalls = client.send.mock.calls.slice(1);
    expect(batchCalls).toHaveLength(1);
    const requests = batchCalls[0][0].input.RequestItems.table;
    expect(requests).toHaveLength(2);
    expect(requests[0].PutRequest.Item).toMatchObject({ userEmail: "owner@example.com", channelId: "c1" });
    expect(requests[1].PutRequest.Item).toMatchObject({ userEmail: "owner@example.com", channelId: "c2" });
  });

  it("saveChannelsは25件ごとに分割してBatchWriteする（issue #205）", async () => {
    const client = {
      send: vi.fn().mockResolvedValueOnce({ Items: [] }).mockResolvedValue({}),
    };
    const store = createChannelsStore("table", { client });
    const channels = Array.from({ length: 60 }, (_, i) => ({ channelId: `c${i}`, name: `チャンネル${i}` }));

    await store.saveChannels("owner@example.com", channels);

    const batchCalls = client.send.mock.calls.slice(1);
    expect(batchCalls.map((call) => call[0].input.RequestItems.table.length)).toEqual([25, 25, 10]);
  });

  it("saveChannelsは未処理分（UnprocessedItems）を再送する", async () => {
    const client = {
      send: vi
        .fn()
        .mockResolvedValueOnce({ Items: [] })
        .mockResolvedValueOnce({
          UnprocessedItems: {
            table: [{ PutRequest: { Item: { userEmail: "owner@example.com", channelId: "c1" } } }],
          },
        })
        .mockResolvedValue({}),
    };
    const store = createChannelsStore("table", { client });

    await store.saveChannels("owner@example.com", [{ channelId: "c1", name: "チャンネルA" }]);

    // Query 1回 + BatchWrite 2回（初回＋未処理分の再送）
    expect(client.send).toHaveBeenCalledTimes(3);
  });

  it("saveChannelsで一覧に無くなった、そのユーザーのチャンネルのみ削除する", async () => {
    const client = {
      send: vi
        .fn()
        .mockResolvedValueOnce({
          Items: [
            { userEmail: "owner@example.com", channelId: "c1", name: "チャンネルA" },
            { userEmail: "owner@example.com", channelId: "c2", name: "チャンネルB" },
          ],
        })
        .mockResolvedValue({}),
    };
    const store = createChannelsStore("table", { client });

    await store.saveChannels("owner@example.com", [{ channelId: "c1", name: "チャンネルA" }]);

    const queryCall = client.send.mock.calls[0][0];
    expect(queryCall.input.ExpressionAttributeValues).toEqual({ ":userEmail": "owner@example.com" });

    const lastCall = client.send.mock.calls.at(-1)[0];
    const requests = lastCall.input.RequestItems.table;
    expect(requests).toContainEqual({
      DeleteRequest: { Key: { userEmail: "owner@example.com", channelId: "c2" } },
    });
  });
});
