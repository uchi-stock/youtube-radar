import { useReducer, useRef } from "react";
import { fetchChannelVideos } from "../channelVideos";
import { toErrorMessage } from "../errorMessage";
import { fetchVideoDetail } from "../videoDetail";
import { fetchVideoTags } from "../videoTags";
import type { SubscribedChannel } from "../youtubeApi";
import { channelVideosReducer, initialChannelVideosState } from "./channelVideosReducer";

/**
 * チャンネル選択・動画一覧取得・タグ絞り込み・動画詳細展開の状態と操作。
 * App.tsxから抽出したもの（issue #204）。ログイン状態はuseLogin側に残し、
 * ここはアクセストークンと文字起こしAPIのURLを受け取るだけにする。
 * 状態の遷移はchannelVideosReducerに集め、ここは通信と古い応答の破棄だけを受け持つ。
 */
export function useChannelVideos(accessToken: string | null, transcriptApiBaseUrl: string | undefined) {
  const [state, dispatch] = useReducer(channelVideosReducer, initialChannelVideosState);
  // チャンネル選択のたびに進めるリクエスト世代。古いリクエストの応答が後から
  // 解決しても、現在の画面を上書きしないためのstale-response guard（issue #200）。
  const channelRequestRef = useRef(0);

  function reset() {
    channelRequestRef.current += 1;
    dispatch({ type: "reset" });
  }

  async function selectChannel(channel: SubscribedChannel) {
    const requestId = ++channelRequestRef.current;
    const isCurrent = () => channelRequestRef.current === requestId;
    dispatch({ type: "channelSelected", channel });
    try {
      const videos = await fetchChannelVideos(channel.channelId, accessToken as string);
      if (!isCurrent()) return;
      dispatch({ type: "videosLoaded", videos });

      // タグの取得はベストエフォート。失敗しても動画一覧自体は表示する（絞り込みチップが
      // 出ないだけで、一覧の閲覧自体は継続できるようにするため）。
      if (transcriptApiBaseUrl) {
        fetchVideoTags(
          videos.map((v) => v.videoId),
          transcriptApiBaseUrl,
        )
          .then((tagsMap) => {
            if (isCurrent()) {
              dispatch({ type: "tagsLoaded", videoTags: Object.fromEntries(tagsMap) });
            }
          })
          .catch((error) => {
            console.error("動画タグの取得に失敗しました", error);
          });
      }
    } catch (error) {
      if (!isCurrent()) return;
      dispatch({ type: "videosFailed", errorMessage: toErrorMessage(error) });
    }
  }

  function backToChannels() {
    reset();
  }

  function toggleTag(tag: string) {
    dispatch({ type: "tagToggled", tag });
  }

  async function toggleVideo(videoId: string) {
    if (state.expandedVideoId === videoId) {
      dispatch({ type: "videoCollapsed" });
      return;
    }
    dispatch({ type: "videoExpanded", videoId });

    if (!transcriptApiBaseUrl || state.videoDetails[videoId]) {
      return;
    }
    dispatch({ type: "videoDetailChanged", videoId, entry: { state: "loading" } });
    try {
      const detail = await fetchVideoDetail(videoId, transcriptApiBaseUrl);
      dispatch({ type: "videoDetailChanged", videoId, entry: { state: "loaded", detail } });
    } catch (error) {
      dispatch({
        type: "videoDetailChanged",
        videoId,
        entry: { state: "error", errorMessage: toErrorMessage(error) },
      });
    }
  }

  return {
    ...state,
    selectChannel,
    backToChannels,
    toggleTag,
    toggleVideo,
    reset,
  };
}
