import { describe, expect, it, vi } from "vitest";
import { fetchChannelVideos, getVideoDetailsMap } from "./channelVideos";

function jsonResponse(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 401, json: async () => body } as Response;
}

describe("fetchChannelVideos", () => {
  it("アップロード済みプレイリストから最新動画一覧をメタ情報付きで取得する", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ items: [{ contentDetails: { relatedPlaylists: { uploads: "UUxxx" } } }] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              snippet: {
                resourceId: { videoId: "v1" },
                title: "動画1",
                publishedAt: "2026-09-01T00:00:00Z",
                thumbnails: { default: { url: "https://example.com/v1.jpg" } },
              },
            },
            {
              snippet: {
                resourceId: { videoId: "v2" },
                title: "動画2",
                publishedAt: "2026-09-02T00:00:00Z",
                thumbnails: {},
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: "v1",
              snippet: { description: "概要1" },
              contentDetails: { duration: "PT1H2M3S", caption: "true" },
              statistics: { viewCount: "1234", likeCount: "56", commentCount: "7" },
            },
            {
              id: "v2",
              snippet: {},
              contentDetails: { duration: "PT5M9S", caption: "false" },
              statistics: {},
            },
          ],
        }),
      );

    const videos = await fetchChannelVideos("UC1", "token-123", fetchImpl);

    expect(videos).toEqual([
      {
        videoId: "v1",
        title: "動画1",
        thumbnailUrl: "https://example.com/v1.jpg",
        publishedAt: "2026-09-01T00:00:00Z",
        viewCount: 1234,
        likeCount: 56,
        commentCount: 7,
        description: "概要1",
        duration: "1:02:03",
        captionAvailable: true,
      },
      {
        videoId: "v2",
        title: "動画2",
        thumbnailUrl: "",
        publishedAt: "2026-09-02T00:00:00Z",
        viewCount: 0,
        likeCount: 0,
        commentCount: 0,
        description: "",
        duration: "5:09",
        captionAvailable: false,
      },
    ]);
    const [channelsUrl, channelsInit] = fetchImpl.mock.calls[0];
    expect(channelsUrl).toContain("https://www.googleapis.com/youtube/v3/channels");
    expect(channelsInit.headers.authorization).toBe("Bearer token-123");
    const [videosUrl] = fetchImpl.mock.calls[2];
    expect(videosUrl).toContain("part=snippet%2CcontentDetails%2Cstatistics");
  });

  it("アップロード済みプレイリストが無い場合は空配列を返す", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse({ items: [] }));

    const videos = await fetchChannelVideos("UC1", "token-123", fetchImpl);

    expect(videos).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("HTTPエラーの場合は例外を投げる", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse({}, false));

    await expect(fetchChannelVideos("UC1", "token-123", fetchImpl)).rejects.toThrow("HTTP 401");
  });
});

describe("getVideoDetailsMap", () => {
  it("50件を超える場合は50件ごとに分割して取得する（#208）", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `v${i}`);
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const chunkIds = new URL(url).searchParams.get("id")!.split(",");
      return jsonResponse({ items: chunkIds.map((id) => ({ id })) });
    });
    const details = await getVideoDetailsMap(ids, "token-123", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(details.size).toBe(60);
  });

  it("24時間を超える動画の長さ（日・週を含むISO 8601）も表示できる", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        items: [
          { id: "long", contentDetails: { duration: "P1DT2H3M4S" } },
          { id: "week", contentDetails: { duration: "P1W" } },
          { id: "broken", contentDetails: { duration: "PT" } },
        ],
      }),
    );
    const details = await getVideoDetailsMap(["long", "week", "broken"], "token-123", fetchImpl);
    expect(details.get("long")?.duration).toBe("26:03:04");
    expect(details.get("week")?.duration).toBe("168:00:00");
    expect(details.get("broken")?.duration).toBe("0:00");
  });
});
