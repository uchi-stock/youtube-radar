import { useState } from "react";
import ChannelList from "./ChannelList";
import formatBuildTime from "./formatBuildTime"; // symlink
import LoginScreen from "./LoginScreen";
import ServiceWorkerRegistration from "./ServiceWorkerRegistration"; // symlink
import UpdateNotifier from "./UpdateNotifier"; // symlink
import UserMenu from "./UserMenu";
import VideoList from "./VideoList";
import { useChannelVideos } from "./hooks/useChannelVideos";
import { useLogin } from "./hooks/useLogin";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const TRANSCRIPT_API_BASE_URL = import.meta.env.VITE_TRANSCRIPT_API_BASE_URL as string | undefined;

export default function App() {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { status, channels, userInfo, accessToken, errorMessage, returningUser, login, logout } = useLogin(
    GOOGLE_CLIENT_ID,
    TRANSCRIPT_API_BASE_URL,
  );
  const {
    selectedChannel,
    videos,
    videosStatus,
    videosErrorMessage,
    expandedVideoId,
    videoDetails,
    videoTags,
    selectedTags,
    selectChannel: handleSelectChannel,
    backToChannels: handleBackToChannels,
    toggleTag: handleToggleTag,
    toggleVideo: handleToggleVideo,
    reset: resetChannelVideos,
  } = useChannelVideos(accessToken, TRANSCRIPT_API_BASE_URL);

  async function handleLogout() {
    resetChannelVideos();
    await logout();
    setUserMenuOpen(false);
  }

  return (
    <div className="container py-4">
      <ServiceWorkerRegistration />
      <UpdateNotifier />
      <div className="d-flex justify-content-between align-items-start mb-4">
        <h1 className="h3 mb-0">
          youtube-radar{" "}
          <small className="text-muted fs-6">
            v{__APP_VERSION__}（{formatBuildTime(__APP_BUILD_TIME__)}）
          </small>
        </h1>
        {userInfo?.picture && (
          <UserMenu
            userInfo={userInfo}
            isOpen={userMenuOpen}
            onToggle={() => setUserMenuOpen((open) => !open)}
            onLogout={handleLogout}
          />
        )}
      </div>

      {status !== "loaded" && (
        <LoginScreen status={status} returningUser={returningUser} errorMessage={errorMessage} onLogin={login} />
      )}

      {status === "loaded" && !selectedChannel && (
        <ChannelList channels={channels} onSelectChannel={handleSelectChannel} />
      )}

      {status === "loaded" && selectedChannel && (
        <>
          <div className="d-flex justify-content-between align-items-center mb-3">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={handleBackToChannels}>
              ← チャンネル一覧に戻る
            </button>
          </div>
          <h2 className="h5 mb-3">{selectedChannel.title}の最新動画</h2>

          {videosStatus === "loading" && <p>読み込み中...</p>}

          {videosStatus === "error" && videosErrorMessage && (
            <p className="text-danger" role="alert">
              {videosErrorMessage}
            </p>
          )}

          {videosStatus === "loaded" && (
            <VideoList
              videos={videos}
              videoTags={videoTags}
              selectedTags={selectedTags}
              onToggleTag={handleToggleTag}
              expandedVideoId={expandedVideoId}
              videoDetails={videoDetails}
              onToggleVideo={handleToggleVideo}
              transcriptApiBaseUrl={TRANSCRIPT_API_BASE_URL}
            />
          )}
        </>
      )}
    </div>
  );
}
