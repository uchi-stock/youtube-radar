import { useRef, useState } from "react";
import { fetchChannelVideos, type ChannelVideo } from "../channelVideos";
import { toErrorMessage } from "../errorMessage";
import { fetchVideoDetail } from "../videoDetail";
import { fetchVideoTags } from "../videoTags";
import type { VideoDetailEntry } from "../VideoList";
import type { SubscribedChannel } from "../youtubeApi";

export type VideosStatus = "idle" | "loading" | "loaded" | "error";

/**
 * チャンネル選択・動画一覧取得・タグ絞り込み・動画詳細展開の状態と操作。
 * App.tsxから抽出したもの（issue #204）。ログイン状態はApp側に残し、
 * ここはアクセストークンと文字起こしAPIのURLを受け取るだけにする。
 */
export function useChannelVideos(accessToken: string | null, transcriptApiBaseUrl: string | undefined) {
  const [selectedChannel, setSelectedChannel] = useState<SubscribedChannel | null>(null);
  const [videos, setVideos] = useState<ChannelVideo[]>([]);
  const [videosStatus, setVideosStatus] = useState<VideosStatus>("idle");
  const [videosErrorMessage, setVideosErrorMessage] = useState<string | null>(null);
  const [expandedVideoId, setExpandedVideoId] = useState<string | null>(null);
  const [videoDetails, setVideoDetails] = useState<Record<string, VideoDetailEntry>>({});
  const [videoTags, setVideoTags] = useState<Record<string, string[]>>({});
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  // チャンネル選択のたびに進めるリクエスト世代。古いリクエストの応答が後から
  // 解決しても、現在の画面を上書きしないためのstale-response guard（issue #200）。
  const channelRequestRef = useRef(0);

  function reset() {
    channelRequestRef.current += 1;
    setSelectedChannel(null);
    setVideos([]);
    setVideosStatus("idle");
    setVideosErrorMessage(null);
    setExpandedVideoId(null);
    setVideoDetails({});
    setVideoTags({});
    setSelectedTags(new Set());
  }

  async function selectChannel(channel: SubscribedChannel) {
    const requestId = ++channelRequestRef.current;
    const isCurrent = () => channelRequestRef.current === requestId;
    setSelectedChannel(channel);
    setVideosStatus("loading");
    setVideosErrorMessage(null);
    setVideoTags({});
    setSelectedTags(new Set());
    try {
      const result = await fetchChannelVideos(channel.channelId, accessToken as string);
      if (!isCurrent()) return;
      setVideos(result);
      setVideosStatus("loaded");

      // タグの取得はベストエフォート。失敗しても動画一覧自体は表示する（絞り込みチップが
      // 出ないだけで、一覧の閲覧自体は継続できるようにするため）。
      if (transcriptApiBaseUrl) {
        fetchVideoTags(
          result.map((v) => v.videoId),
          transcriptApiBaseUrl,
        )
          .then((tagsMap) => {
            if (isCurrent()) {
              setVideoTags(Object.fromEntries(tagsMap));
            }
          })
          .catch((error) => {
            console.error("動画タグの取得に失敗しました", error);
          });
      }
    } catch (error) {
      if (!isCurrent()) return;
      setVideosStatus("error");
      setVideosErrorMessage(toErrorMessage(error));
    }
  }

  function backToChannels() {
    reset();
  }

  function toggleTag(tag: string) {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) {
        next.delete(tag);
      } else {
        next.add(tag);
      }
      return next;
    });
  }

  async function toggleVideo(videoId: string) {
    if (expandedVideoId === videoId) {
      setExpandedVideoId(null);
      return;
    }
    setExpandedVideoId(videoId);

    if (!transcriptApiBaseUrl || videoDetails[videoId]) {
      return;
    }
    setVideoDetails((prev) => ({ ...prev, [videoId]: { state: "loading" } }));
    try {
      const detail = await fetchVideoDetail(videoId, transcriptApiBaseUrl);
      setVideoDetails((prev) => ({ ...prev, [videoId]: { state: "loaded", detail } }));
    } catch (error) {
      setVideoDetails((prev) => ({
        ...prev,
        [videoId]: { state: "error", errorMessage: toErrorMessage(error) },
      }));
    }
  }

  return {
    selectedChannel,
    videos,
    videosStatus,
    videosErrorMessage,
    expandedVideoId,
    videoDetails,
    videoTags,
    selectedTags,
    selectChannel,
    backToChannels,
    toggleTag,
    toggleVideo,
    reset,
  };
}
