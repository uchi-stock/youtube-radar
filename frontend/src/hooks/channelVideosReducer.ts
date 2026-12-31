import type { ChannelVideo } from "../channelVideos";
import type { VideoDetailEntry } from "../VideoList";
import type { SubscribedChannel } from "../youtubeApi";

export type VideosStatus = "idle" | "loading" | "loaded" | "error";

export interface ChannelVideosState {
  selectedChannel: SubscribedChannel | null;
  videos: ChannelVideo[];
  videosStatus: VideosStatus;
  videosErrorMessage: string | null;
  expandedVideoId: string | null;
  videoDetails: Record<string, VideoDetailEntry>;
  videoTags: Record<string, string[]>;
  selectedTags: Set<string>;
}

export type ChannelVideosAction =
  | { type: "reset" }
  | { type: "channelSelected"; channel: SubscribedChannel }
  | { type: "videosLoaded"; videos: ChannelVideo[] }
  | { type: "videosFailed"; errorMessage: string }
  | { type: "tagsLoaded"; videoTags: Record<string, string[]> }
  | { type: "tagToggled"; tag: string }
  | { type: "videoExpanded"; videoId: string }
  | { type: "videoCollapsed" }
  | { type: "videoDetailChanged"; videoId: string; entry: VideoDetailEntry };

export const initialChannelVideosState: ChannelVideosState = {
  selectedChannel: null,
  videos: [],
  videosStatus: "idle",
  videosErrorMessage: null,
  expandedVideoId: null,
  videoDetails: {},
  videoTags: {},
  selectedTags: new Set(),
};

function toggled(tags: Set<string>, tag: string): Set<string> {
  const next = new Set(tags);
  if (!next.delete(tag)) {
    next.add(tag);
  }
  return next;
}

/**
 * チャンネル選択に連動する状態の遷移（issue #204）。
 * チャンネルの切り替えと初期化は、必ず初期状態から作り、項目を足しても初期化が漏れないようにする。
 */
export function channelVideosReducer(state: ChannelVideosState, action: ChannelVideosAction): ChannelVideosState {
  switch (action.type) {
    case "reset":
      return initialChannelVideosState;
    case "channelSelected":
      return { ...initialChannelVideosState, selectedChannel: action.channel, videosStatus: "loading" };
    case "videosLoaded":
      return { ...state, videos: action.videos, videosStatus: "loaded" };
    case "videosFailed":
      return { ...state, videosStatus: "error", videosErrorMessage: action.errorMessage };
    case "tagsLoaded":
      return { ...state, videoTags: action.videoTags };
    case "tagToggled":
      return { ...state, selectedTags: toggled(state.selectedTags, action.tag) };
    case "videoExpanded":
      return { ...state, expandedVideoId: action.videoId };
    case "videoCollapsed":
      return { ...state, expandedVideoId: null };
    case "videoDetailChanged":
      return { ...state, videoDetails: { ...state.videoDetails, [action.videoId]: action.entry } };
  }
}
