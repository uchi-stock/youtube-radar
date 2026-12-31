import { describe, expect, it } from "vitest";
import { channelVideosReducer, initialChannelVideosState, type ChannelVideosState } from "./channelVideosReducer";
import type { ChannelVideo } from "../channelVideos";
import type { SubscribedChannel } from "../youtubeApi";

const channelA: SubscribedChannel = { channelId: "ch-a", title: "A", thumbnailUrl: "" };
const channelB: SubscribedChannel = { channelId: "ch-b", title: "B", thumbnailUrl: "" };

const video: ChannelVideo = {
  videoId: "v1",
  title: "動画v1",
  thumbnailUrl: "",
  publishedAt: "2026-01-01T00:00:00Z",
  viewCount: 0,
  likeCount: 0,
  commentCount: 0,
  description: "",
  duration: "",
  captionAvailable: false,
};

// すべての項目が初期値と異なる状態。初期化の漏れを検知するために使う。
const filledState: ChannelVideosState = {
  selectedChannel: channelA,
  videos: [video],
  videosStatus: "error",
  videosErrorMessage: "HTTP 500",
  expandedVideoId: "v1",
  videoDetails: { v1: { state: "loading" } },
  videoTags: { v1: ["音楽"] },
  selectedTags: new Set(["音楽"]),
};

describe("channelVideosReducer", () => {
  it("resetは、すべての項目を初期状態へ戻す", () => {
    expect(channelVideosReducer(filledState, { type: "reset" })).toEqual(initialChannelVideosState);
  });

  it("channelSelectedは、前のチャンネルの状態を残さず読み込み中にする", () => {
    expect(channelVideosReducer(filledState, { type: "channelSelected", channel: channelB })).toEqual({
      ...initialChannelVideosState,
      selectedChannel: channelB,
      videosStatus: "loading",
    });
  });

  it("videosLoadedとvideosFailedは、選択中のチャンネルを保ったまま結果を反映する", () => {
    const loading = channelVideosReducer(initialChannelVideosState, { type: "channelSelected", channel: channelA });

    expect(channelVideosReducer(loading, { type: "videosLoaded", videos: [video] })).toEqual({
      ...loading,
      videos: [video],
      videosStatus: "loaded",
    });
    expect(channelVideosReducer(loading, { type: "videosFailed", errorMessage: "HTTP 500" })).toEqual({
      ...loading,
      videosStatus: "error",
      videosErrorMessage: "HTTP 500",
    });
  });

  it("tagToggledは、元のSetを変えずに選択を切り替える", () => {
    const selected = channelVideosReducer(initialChannelVideosState, { type: "tagToggled", tag: "音楽" });
    expect(selected.selectedTags).toEqual(new Set(["音楽"]));
    expect(initialChannelVideosState.selectedTags.size).toBe(0);

    const unselected = channelVideosReducer(selected, { type: "tagToggled", tag: "音楽" });
    expect(unselected.selectedTags).toEqual(new Set());
    expect(selected.selectedTags).toEqual(new Set(["音楽"]));
  });

  it("videoDetailChangedは、対象の動画だけを更新し、展開の状態は変えない", () => {
    const next = channelVideosReducer(filledState, {
      type: "videoDetailChanged",
      videoId: "v2",
      entry: { state: "error", errorMessage: "HTTP 503" },
    });
    expect(next.videoDetails).toEqual({
      v1: { state: "loading" },
      v2: { state: "error", errorMessage: "HTTP 503" },
    });
    expect(next.expandedVideoId).toBe("v1");
  });
});
