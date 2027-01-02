import { describe, expect, it, vi } from "vitest";
import { getVideoDetail, getVideosByIds } from "../src/transcriptApi.js";
import { VIDEO_STATUS } from "../src/lib/dynamoStore.js";

function fakeStore({ items = {} } = {}) {
  return {
    getStatus: vi.fn(async (videoId) => items[videoId]),
  };
}

const video = { videoId: "v1", channelName: "テストチャンネル", title: "テスト動画", publishedAt: "2026-09-01" };

describe("getVideoDetail", () => {
  it("登録済みの動画の処理状態・要約・タグを返す", async () => {
    const summary = { summary: ["a", "b", "c"], importance: 3, recommendation: 3 };
    const store = fakeStore({
      items: { v1: { ...video, status: VIDEO_STATUS.COMPLETED, summary, tags: ["ゲーム実況"] } },
    });

    const detail = await getVideoDetail({ store, videoId: "v1" });

    expect(detail).toEqual({
      videoId: "v1",
      status: VIDEO_STATUS.COMPLETED,
      channelName: video.channelName,
      title: video.title,
      publishedAt: video.publishedAt,
      summary,
      tags: ["ゲーム実況"],
    });
  });

  it("要約がまだ無い場合はsummaryにnullを返す", async () => {
    const store = fakeStore({ items: { v1: { ...video, status: VIDEO_STATUS.PENDING } } });

    const detail = await getVideoDetail({ store, videoId: "v1" });

    expect(detail?.summary).toBeNull();
  });

  it("tagsが無い場合は空配列を返す", async () => {
    const store = fakeStore({ items: { v1: { ...video, status: VIDEO_STATUS.PENDING } } });

    const detail = await getVideoDetail({ store, videoId: "v1" });

    expect(detail?.tags).toEqual([]);
  });

  it("未登録のvideoIdの場合はnullを返す", async () => {
    const store = fakeStore();

    const detail = await getVideoDetail({ store, videoId: "unknown" });

    expect(detail).toBeNull();
  });
});

describe("getVideosByIds", () => {
  it("複数動画の処理状態・タグをまとめて返す", async () => {
    const store = fakeStore({
      items: {
        v1: { ...video, status: VIDEO_STATUS.COMPLETED, tags: ["ゲーム実況"] },
        v2: { ...video, videoId: "v2", status: VIDEO_STATUS.PENDING },
      },
    });

    const details = await getVideosByIds({ store, videoIds: ["v1", "v2", "unknown"] });

    expect(details).toHaveLength(2);
    expect(details.map((d) => d.videoId)).toEqual(["v1", "v2"]);
    expect(details[0].tags).toEqual(["ゲーム実況"]);
  });

  it("該当する動画が無い場合は空配列を返す", async () => {
    const store = fakeStore();

    const details = await getVideosByIds({ store, videoIds: ["unknown"] });

    expect(details).toEqual([]);
  });
});
