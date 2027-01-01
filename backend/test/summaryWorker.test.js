import { describe, expect, it, vi } from "vitest";
import { getPendingVideos, summarizePendingVideos } from "../src/summaryWorker.js";
import { VIDEO_STATUS } from "../src/lib/dynamoStore.js";

function jsonResponse(body, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => body };
}

function llmResponse(payload) {
  return jsonResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] });
}

const summaryPayload = { summary: ["a", "b", "c"], importance: 3, recommendation: 3, tags: ["ゲーム実況"] };

const env = {
  GEMINI_API_KEY: "llm-key",
  LINE_CHANNEL_ACCESS_TOKEN: "line-token",
  LINE_USER_ID: "line-user",
};

function fakeStore({ pending = [], failed = [], notFound = [] } = {}) {
  return {
    loadByStatus: vi.fn(async (status) => {
      if (status === VIDEO_STATUS.PENDING) return pending;
      if (status === VIDEO_STATUS.FAILED) return failed;
      if (status === VIDEO_STATUS.TRANSCRIPT_NOT_FOUND) return notFound;
      return [];
    }),
    setStatus: vi.fn(async () => {}),
  };
}

const video = {
  videoId: "v1",
  status: VIDEO_STATUS.PENDING,
  channelName: "テストチャンネル",
  title: "テスト動画",
  publishedAt: "2026-09-01",
  description: "動画の概要欄",
};

const silentLogger = () => ({ error: vi.fn(), warn: vi.fn() });

describe("getPendingVideos", () => {
  it("PENDINGの動画をmaxVideosPerRunまで返す", async () => {
    const store = fakeStore({ pending: [video, { ...video, videoId: "v2" }] });

    const videos = await getPendingVideos({ store, maxVideosPerRun: 1 });

    expect(videos).toEqual([video]);
  });

  it("間隔が空いたFAILEDとTRANSCRIPT_NOT_FOUNDをリトライ対象に含める（issue #199）", async () => {
    const now = Date.parse("2026-09-10T00:00:00Z");
    const store = fakeStore({
      pending: [video],
      failed: [
        { videoId: "old-failed", status: VIDEO_STATUS.FAILED, retryCount: 1, updatedAt: "2026-09-09T00:00:00Z" },
        { videoId: "fresh-failed", status: VIDEO_STATUS.FAILED, retryCount: 1, updatedAt: "2026-09-09T23:00:00Z" },
        { videoId: "exhausted", status: VIDEO_STATUS.FAILED, retryCount: 5, updatedAt: "2026-08-01T00:00:00Z" },
      ],
      notFound: [
        { videoId: "old-not-found", status: VIDEO_STATUS.TRANSCRIPT_NOT_FOUND, retryCount: 1, updatedAt: "2026-09-06T00:00:00Z" },
        { videoId: "fresh-not-found", status: VIDEO_STATUS.TRANSCRIPT_NOT_FOUND, retryCount: 1, updatedAt: "2026-09-09T00:00:00Z" },
      ],
    });

    const videos = await getPendingVideos({ store, now });

    expect(videos.map((v) => v.videoId)).toEqual(["v1", "old-not-found", "old-failed"]);
  });

  it("retryCountやupdatedAtが無い旧レコードもリトライ対象にする", async () => {
    const store = fakeStore({ failed: [{ videoId: "legacy", status: VIDEO_STATUS.FAILED }] });

    const videos = await getPendingVideos({ store, now: Date.parse("2026-09-10T00:00:00Z") });

    expect(videos.map((v) => v.videoId)).toEqual(["legacy"]);
  });
});

describe("summarizePendingVideos", () => {
  it("概要欄から要約してLINE通知し、COMPLETEDにする（字幕は使わない）", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(llmResponse(summaryPayload)).mockResolvedValueOnce(jsonResponse({}));
    const store = fakeStore({ pending: [video] });

    const results = await summarizePendingVideos({ store, env, deps: { fetchImpl }, logger: silentLogger() });

    expect(results).toEqual([{ videoId: "v1", status: "reported", lineNotified: true }]);
    expect(store.setStatus).toHaveBeenCalledWith(
      "v1",
      VIDEO_STATUS.COMPLETED,
      expect.objectContaining({ summary: expect.any(Object), tags: ["ゲーム実況"] }),
    );
    // 外部呼び出しはLLMとLINEの2回だけで、YouTubeへは字幕を取りに行かない
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const prompt = JSON.parse(fetchImpl.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(prompt).toContain("動画の概要欄");
    expect(prompt).not.toContain("文字起こし");
  });

  it("概要欄が無い・空でも失敗せずCOMPLETEDにする", async () => {
    const fetchImpl = vi.fn(async (url) =>
      url.includes("line.me") ? jsonResponse({}) : llmResponse(summaryPayload),
    );
    const store = fakeStore({
      pending: [
        { ...video, description: "" },
        { ...video, videoId: "v2", description: undefined },
      ],
    });

    const results = await summarizePendingVideos({ store, env, deps: { fetchImpl }, logger: silentLogger() });

    expect(results.map((r) => r.status)).toEqual(["reported", "reported"]);
  });

  it("LINE未設定の場合は通知をスキップしてCOMPLETEDにする", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(llmResponse(summaryPayload));
    const store = fakeStore({ pending: [video] });
    const logger = silentLogger();

    const results = await summarizePendingVideos({
      store,
      env: { GEMINI_API_KEY: "llm-key" },
      deps: { fetchImpl },
      logger,
    });

    expect(results).toEqual([{ videoId: "v1", status: "reported", lineNotified: false }]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalled();
  });

  it("1件が失敗してもFAILEDとして記録し、残りの処理を続ける", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockResolvedValueOnce(llmResponse(summaryPayload))
      .mockResolvedValueOnce(jsonResponse({}));
    const store = fakeStore({ pending: [video, { ...video, videoId: "v2" }] });

    const results = await summarizePendingVideos({ store, env, deps: { fetchImpl }, logger: silentLogger() });

    expect(results.map((r) => r.status)).toEqual(["failed", "reported"]);
    expect(store.setStatus).toHaveBeenCalledWith(
      "v1",
      VIDEO_STATUS.FAILED,
      expect.objectContaining({ description: "動画の概要欄", retryCount: 1 }),
    );
  });

  it("FAILEDの記録にも失敗した場合は、例外を投げずにログへ残す", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, false));
    const store = fakeStore({ pending: [video] });
    store.setStatus.mockRejectedValue(new Error("dynamo down"));
    const logger = silentLogger();

    const results = await summarizePendingVideos({ store, env, deps: { fetchImpl }, logger });

    expect(results[0].status).toBe("failed");
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("dynamo down"));
  });

  it("1回の実行で処理する件数をmaxVideosPerRunまでにする", async () => {
    const fetchImpl = vi.fn(async (url) =>
      url.includes("line.me") ? jsonResponse({}) : llmResponse(summaryPayload),
    );
    const store = fakeStore({ pending: [video, { ...video, videoId: "v2" }] });

    const results = await summarizePendingVideos({
      store,
      env,
      deps: { fetchImpl },
      logger: silentLogger(),
      maxVideosPerRun: 1,
    });

    expect(results).toHaveLength(1);
  });
});
