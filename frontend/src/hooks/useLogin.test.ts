import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLogin } from "./useLogin";
import * as googleAuthModule from "../googleAuth";
import * as googleUserInfoModule from "../googleUserInfo";
import * as loginPreferenceModule from "../loginPreference";
import * as syncChannelsModule from "../syncChannels";
import * as youtubeApiModule from "../youtubeApi";
import type { SubscribedChannel } from "../youtubeApi";

vi.mock("../googleAuth");
vi.mock("../googleUserInfo");
vi.mock("../loginPreference");
vi.mock("../syncChannels");
vi.mock("../youtubeApi");

const channels: SubscribedChannel[] = [{ channelId: "ch-a", title: "A", thumbnailUrl: "" }];
const userInfo = { name: "テストユーザー", picture: "https://example.test/icon.png" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loginPreferenceModule.loadLoginPreference).mockReturnValue(null);
  vi.mocked(googleAuthModule.requestAccessToken).mockResolvedValue("token-1");
  vi.mocked(googleAuthModule.revokeAccessToken).mockResolvedValue(undefined);
  vi.mocked(youtubeApiModule.fetchSubscribedChannels).mockResolvedValue(channels);
  vi.mocked(googleUserInfoModule.fetchGoogleUserInfo).mockResolvedValue(userInfo);
  vi.mocked(syncChannelsModule.syncChannels).mockResolvedValue(undefined);
});

describe("useLogin", () => {
  it("Client IDが未設定なら、トークンを取りに行かずエラーにする", async () => {
    const { result } = renderHook(() => useLogin(undefined, undefined));

    await act(async () => {
      await result.current.login();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.errorMessage).toContain("VITE_GOOGLE_CLIENT_ID");
    expect(googleAuthModule.requestAccessToken).not.toHaveBeenCalled();
  });

  it("ログインに成功すると、チャンネル・ユーザー情報・トークンを保持し、再訪問用の記録と同期をする", async () => {
    const { result } = renderHook(() => useLogin("client-id", "https://api.example.test"));

    await act(async () => {
      await result.current.login();
    });

    expect(googleAuthModule.requestAccessToken).toHaveBeenCalledWith("client-id", { silent: false });
    expect(result.current.status).toBe("loaded");
    expect(result.current.accessToken).toBe("token-1");
    expect(result.current.channels).toEqual(channels);
    expect(result.current.userInfo).toEqual(userInfo);
    expect(result.current.errorMessage).toBeNull();
    expect(loginPreferenceModule.saveLoginPreference).toHaveBeenCalledWith({
      name: userInfo.name,
      picture: userInfo.picture,
    });
    expect(result.current.returningUser).toEqual({ name: userInfo.name, picture: userInfo.picture });
    expect(syncChannelsModule.syncChannels).toHaveBeenCalledWith(
      channels,
      "token-1",
      "https://api.example.test",
    );
  });

  it("チャンネル同期に失敗しても、ログイン自体は成功のままにする", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(syncChannelsModule.syncChannels).mockRejectedValue(new Error("sync down"));
    const { result } = renderHook(() => useLogin("client-id", "https://api.example.test"));

    await act(async () => {
      await result.current.login();
    });

    expect(result.current.status).toBe("loaded");
    expect(result.current.channels).toEqual(channels);
    await waitFor(() => expect(console.error).toHaveBeenCalled());
  });

  it("ログインに失敗したら、エラー状態と理由を出す", async () => {
    vi.mocked(googleAuthModule.requestAccessToken).mockRejectedValue(new Error("popup closed"));
    const { result } = renderHook(() => useLogin("client-id", undefined));

    await act(async () => {
      await result.current.login();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.errorMessage).toContain("popup closed");
    expect(result.current.accessToken).toBeNull();
    expect(result.current.channels).toEqual([]);
  });

  it("再訪問時はマウント時にサイレント再ログインを試みる", async () => {
    vi.mocked(loginPreferenceModule.loadLoginPreference).mockReturnValue({
      name: userInfo.name,
      picture: userInfo.picture,
    });
    const { result } = renderHook(() => useLogin("client-id", undefined));

    await waitFor(() => expect(result.current.status).toBe("loaded"));
    expect(googleAuthModule.requestAccessToken).toHaveBeenCalledWith("client-id", { silent: true });
    expect(result.current.channels).toEqual(channels);
  });

  it("サイレント再ログインに失敗したら、エラーを出さずログイン前画面に戻す", async () => {
    vi.mocked(loginPreferenceModule.loadLoginPreference).mockReturnValue({
      name: userInfo.name,
      picture: userInfo.picture,
    });
    vi.mocked(googleAuthModule.requestAccessToken).mockRejectedValue(new Error("session expired"));
    const { result } = renderHook(() => useLogin("client-id", undefined));

    await waitFor(() => expect(googleAuthModule.requestAccessToken).toHaveBeenCalled());
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.accessToken).toBeNull();
  });

  it("ログアウトすると、トークンを失効させて状態と再訪問用の記録を消す", async () => {
    const { result } = renderHook(() => useLogin("client-id", undefined));
    await act(async () => {
      await result.current.login();
    });
    expect(result.current.status).toBe("loaded");

    await act(async () => {
      await result.current.logout();
    });

    expect(googleAuthModule.revokeAccessToken).toHaveBeenCalledWith("token-1");
    expect(loginPreferenceModule.clearLoginPreference).toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
    expect(result.current.accessToken).toBeNull();
    expect(result.current.channels).toEqual([]);
    expect(result.current.userInfo).toBeNull();
    expect(result.current.returningUser).toBeNull();
    expect(result.current.errorMessage).toBeNull();
  });
});
