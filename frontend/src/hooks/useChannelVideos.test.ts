import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChannelVideos } from "./useChannelVideos";
import * as channelVideosModule from "../channelVideos";
import * as videoDetailModule from "../videoDetail";
import * as videoTagsModule from "../videoTags";
import type { ChannelVideo } from "../channelVideos";
import type { SubscribedChannel } from "../youtubeApi";

vi.mock("../channelVideos");
vi.mock("../videoDetail");
vi.mock("../videoTags");

const channelA: SubscribedChannel = { channelId: "ch-a", title: "A", thumbnailUrl: "" };
const channelB: SubscribedChannel = { channelId: "ch-b", title: "B", thumbnailUrl: "" };

function video(videoId: string): ChannelVideo {
  return {
    videoId,
    title: `動画${videoId}`,
    thumbnailUrl: "",
    publishedAt: "2026-01-01T00:00:00Z",
    viewCount: 0,
    likeCount: 0,
    commentCount: 0,
    description: "",
    duration: "",
    captionAvailable: false,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(videoTagsModule.fetchVideoTags).mockResolvedValue(new Map());
});

describe("useChannelVideos", () => {
  it("チャンネルを選ぶと動画とタグを読み込み、タグの選択を切り替えられる", async () => {
    vi.mocked(channelVideosModule.fetchChannelVideos).mockResolvedValue([video("v1")]);
    vi.mocked(videoTagsModule.fetchVideoTags).mockResolvedValue(new Map([["v1", ["音楽"]]]));
    const { result } = renderHook(() => useChannelVideos("token", "https://api.example.test"));

    await act(async () => {
      await result.current.selectChannel(channelA);
    });
    expect(result.current.selectedChannel).toEqual(channelA);
    expect(result.current.videosStatus).toBe("loaded");
    expect(result.current.videos.map((v) => v.videoId)).toEqual(["v1"]);
    await waitFor(() => expect(result.current.videoTags).toEqual({ v1: ["音楽"] }));

    act(() => result.current.toggleTag("音楽"));
    expect(result.current.selectedTags).toEqual(new Set(["音楽"]));
    act(() => result.current.toggleTag("音楽"));
    expect(result.current.selectedTags).toEqual(new Set());
  });

  it("古いチャンネルの応答が後から届いても、現在の画面を上書きしない（#200）", async () => {
    let resolveA: (videos: ChannelVideo[]) => void = () => {};
    vi.mocked(channelVideosModule.fetchChannelVideos).mockImplementation((channelId) =>
      channelId === "ch-a"
        ? new Promise<ChannelVideo[]>((resolve) => {
            resolveA = resolve;
          })
        : Promise.resolve([video("v-b")]),
    );
    const { result } = renderHook(() => useChannelVideos("token", undefined));

    let pendingA: Promise<void> = Promise.resolve();
    act(() => {
      pendingA = result.current.selectChannel(channelA);
    });
    await act(async () => {
      await result.current.selectChannel(channelB);
    });
    expect(result.current.videos.map((v) => v.videoId)).toEqual(["v-b"]);

    await act(async () => {
      resolveA([video("v-a")]);
      await pendingA;
    });
    expect(result.current.selectedChannel).toEqual(channelB);
    expect(result.current.videos.map((v) => v.videoId)).toEqual(["v-b"]);
  });

  it("動画の取得に失敗したらエラー状態になり、タグの失敗では一覧を落とさない", async () => {
    vi.mocked(channelVideosModule.fetchChannelVideos).mockRejectedValueOnce(new Error("HTTP 500"));
    const { result } = renderHook(() => useChannelVideos("token", "https://api.example.test"));
    await act(async () => {
      await result.current.selectChannel(channelA);
    });
    expect(result.current.videosStatus).toBe("error");
    expect(result.current.videosErrorMessage).toContain("HTTP 500");

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(channelVideosModule.fetchChannelVideos).mockResolvedValue([video("v1")]);
    vi.mocked(videoTagsModule.fetchVideoTags).mockRejectedValue(new Error("tags down"));
    await act(async () => {
      await result.current.selectChannel(channelB);
    });
    expect(result.current.videosStatus).toBe("loaded");
    expect(result.current.videos.map((v) => v.videoId)).toEqual(["v1"]);
    expect(result.current.videoTags).toEqual({});
  });

  it("動画を開くと詳細を読み込み、閉じて開き直しても取り直さない。失敗はエラーとして残る", async () => {
    vi.mocked(videoDetailModule.fetchVideoDetail).mockResolvedValue({
      videoId: "v1",
      status: "COMPLETED",
      summary: null,
    });
    const { result } = renderHook(() => useChannelVideos("token", "https://api.example.test"));

    await act(async () => {
      await result.current.toggleVideo("v1");
    });
    expect(result.current.expandedVideoId).toBe("v1");
    expect(result.current.videoDetails["v1"]).toMatchObject({ state: "loaded" });

    await act(async () => {
      await result.current.toggleVideo("v1");
    });
    expect(result.current.expandedVideoId).toBeNull();
    await act(async () => {
      await result.current.toggleVideo("v1");
    });
    expect(videoDetailModule.fetchVideoDetail).toHaveBeenCalledTimes(1);

    vi.mocked(videoDetailModule.fetchVideoDetail).mockRejectedValue(new Error("HTTP 503"));
    await act(async () => {
      await result.current.toggleVideo("v2");
    });
    expect(result.current.videoDetails["v2"]).toMatchObject({ state: "error" });
  });

  it("一覧へ戻ると選択・動画・タグ・展開をすべて初期化する", async () => {
    vi.mocked(channelVideosModule.fetchChannelVideos).mockResolvedValue([video("v1")]);
    const { result } = renderHook(() => useChannelVideos("token", undefined));
    await act(async () => {
      await result.current.selectChannel(channelA);
    });
    act(() => result.current.toggleTag("音楽"));

    act(() => result.current.backToChannels());
    expect(result.current.selectedChannel).toBeNull();
    expect(result.current.videos).toEqual([]);
    expect(result.current.videosStatus).toBe("idle");
    expect(result.current.selectedTags).toEqual(new Set());
    expect(result.current.expandedVideoId).toBeNull();
  });
});
