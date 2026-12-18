import { useEffect, useState } from "react";
import { requestAccessToken, revokeAccessToken } from "../googleAuth";
import { fetchGoogleUserInfo, type GoogleUserInfo } from "../googleUserInfo";
import { clearLoginPreference, loadLoginPreference, saveLoginPreference } from "../loginPreference";
import { syncChannels } from "../syncChannels";
import { toErrorMessage } from "../errorMessage";
import { fetchSubscribedChannels, type SubscribedChannel } from "../youtubeApi";

export type LoginStatus = "idle" | "loading" | "loaded" | "error";

/**
 * ログイン状態・登録チャンネル一覧・ユーザー情報の状態と操作。
 * App.tsxから抽出したもの（issue #204）。チャンネル選択と動画一覧は
 * useChannelVideos側に残し、ここはアクセストークンを渡すだけにする。
 */
export function useLogin(googleClientId: string | undefined, transcriptApiBaseUrl: string | undefined) {
  const [status, setStatus] = useState<LoginStatus>("idle");
  const [channels, setChannels] = useState<SubscribedChannel[]>([]);
  const [userInfo, setUserInfo] = useState<GoogleUserInfo | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [returningUser, setReturningUser] = useState(() => loadLoginPreference());

  // silent: trueの場合、GISの`prompt: ""`によるサイレント再ログイン（再訪問時、
  // Googleのログインセッションが有効であればポップアップを出さずにトークンを再取得する）。
  // 失敗しても無音でフォールバックし、通常のログイン前画面を表示する（エラー表示はしない）。
  async function attemptLogin(silent: boolean) {
    if (!googleClientId) {
      if (silent) return;
      setStatus("error");
      setErrorMessage("Google Client IDが設定されていません（VITE_GOOGLE_CLIENT_ID）");
      return;
    }
    setStatus("loading");
    if (!silent) {
      setErrorMessage(null);
    }
    try {
      const token = await requestAccessToken(googleClientId, { silent });
      setAccessToken(token);
      const [channelsResult, userInfoResult] = await Promise.all([
        fetchSubscribedChannels(token),
        fetchGoogleUserInfo(token),
      ]);
      setChannels(channelsResult);
      setUserInfo(userInfoResult);
      if (userInfoResult.picture) {
        saveLoginPreference({ name: userInfoResult.name, picture: userInfoResult.picture });
        setReturningUser({ name: userInfoResult.name, picture: userInfoResult.picture });
      }
      setStatus("loaded");

      // チャンネル一覧のbackendへの同期はベストエフォート。失敗してもログイン自体は成功させる。
      if (transcriptApiBaseUrl) {
        syncChannels(channelsResult, token, transcriptApiBaseUrl).catch((error) => {
          console.error("チャンネル一覧の同期に失敗しました", error);
        });
      }
    } catch (error) {
      if (silent) {
        setStatus("idle");
        return;
      }
      setStatus("error");
      setErrorMessage(toErrorMessage(error));
    }
  }

  // 再訪問時（以前ログイン済みの記録がある場合）、マウント時に一度だけサイレント
  // 再ログインを試みる。Googleセッションが有効な間はログインボタンを押す操作を省略できる。
  useEffect(() => {
    if (returningUser) {
      // マウント時に一度だけサイレント取得を試みる（外部システムとの同期）
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void attemptLogin(true);
    }
    // attemptLoginは毎回作り直されるため依存に入れない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function login() {
    await attemptLogin(false);
  }

  async function logout() {
    if (accessToken) {
      await revokeAccessToken(accessToken);
    }
    setAccessToken(null);
    setChannels([]);
    setUserInfo(null);
    setStatus("idle");
    setErrorMessage(null);
    clearLoginPreference();
    setReturningUser(null);
  }

  return {
    status,
    channels,
    userInfo,
    accessToken,
    errorMessage,
    returningUser,
    login,
    logout,
  };
}
