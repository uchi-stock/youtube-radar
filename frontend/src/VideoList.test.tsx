import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import VideoList from "./VideoList";
import type { ChannelVideo } from "./channelVideos";

const videos: ChannelVideo[] = [
  {
    videoId: "v1",
    title: "動画A",
    thumbnailUrl: "https://example.test/a.png",
    publishedAt: "2026-01-01T00:00:00Z",
    viewCount: 12345,
    likeCount: 678,
    commentCount: 90,
    description: "説明文",
    duration: "10:00",
    captionAvailable: true,
  },
  {
    videoId: "v2",
    title: "動画B",
    thumbnailUrl: "",
    publishedAt: "2026-01-02T00:00:00Z",
    viewCount: 10,
    likeCount: 1,
    commentCount: 0,
    description: "",
    duration: "",
    captionAvailable: false,
  },
];

function renderList(overrides: Partial<Parameters<typeof VideoList>[0]> = {}) {
  const props = {
    videos,
    videoTags: { v1: ["音楽"], v2: ["料理"] },
    selectedTags: new Set<string>(),
    onToggleTag: vi.fn(),
    expandedVideoId: null,
    videoDetails: {},
    onToggleVideo: vi.fn(),
    transcriptApiBaseUrl: "https://example.test",
    ...overrides,
  };
  render(<VideoList {...props} />);
  return props;
}

describe("VideoList", () => {
  it("タイトル・再生回数・長さを表示し、サムネイルはあるときだけ出す", () => {
    const { container } = render(<VideoList {...{
      videos, videoTags: {}, selectedTags: new Set<string>(), onToggleTag: vi.fn(),
      expandedVideoId: null, videoDetails: {}, onToggleVideo: vi.fn(), transcriptApiBaseUrl: undefined,
    }} />);
    expect(screen.getByText("動画A")).toBeInTheDocument();
    expect(screen.getByText(/12,345回視聴・10:00/)).toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });

  it("選択中のタグで絞り込み、タグの選択状態を読み上げにも伝える", () => {
    const props = renderList({ selectedTags: new Set(["音楽"]) });
    expect(screen.getByText("動画A")).toBeInTheDocument();
    expect(screen.queryByText("動画B")).toBeNull();
    const selected = screen.getByRole("button", { name: "音楽" });
    expect(selected).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "料理" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(selected);
    expect(props.onToggleTag).toHaveBeenCalledWith("音楽");
  });

  it("動画を押すと開閉を通知する", () => {
    const props = renderList();
    fireEvent.click(screen.getByRole("button", { name: /動画B/ }));
    expect(props.onToggleVideo).toHaveBeenCalledWith("v2");
  });

  it("開いた動画では詳細と要約を表示する", () => {
    renderList({
      expandedVideoId: "v1",
      videoDetails: {
        v1: {
          state: "loaded",
          detail: {
            videoId: "v1",
            status: "COMPLETED",
            summary: { summary: ["要約の1行目", "要約の2行目"], importance: 3, recommendation: 4 },
          },
        },
      },
    });
    expect(screen.getByRole("link", { name: "YouTubeで視聴" })).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=v1",
    );
    expect(screen.getByText("678")).toBeInTheDocument();
    expect(screen.getByText("要約の1行目")).toBeInTheDocument();
    expect(screen.getByText("要約の2行目")).toBeInTheDocument();
    expect(screen.getByText("タイトル・概要欄をもとにした要約")).toBeInTheDocument();
  });

  it("処理状態に応じて案内を出し分ける", () => {
    renderList({
      expandedVideoId: "v1",
      videoDetails: { v1: { state: "loaded", detail: { videoId: "v1", status: "FAILED", summary: null } } },
    });
    expect(screen.getByText("要約に失敗しました")).toBeInTheDocument();
  });

  it("要約APIが未設定ならその旨を出す", () => {
    renderList({ expandedVideoId: "v1", transcriptApiBaseUrl: undefined });
    expect(screen.getByText("要約APIが設定されていません")).toBeInTheDocument();
  });
});
