import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const summarizePendingVideos = vi.fn();

vi.mock("../src/lib/dynamoStore.js", () => ({
  createStore: vi.fn(() => ({})),
}));
vi.mock("../src/summaryWorker.js", () => ({
  summarizePendingVideos,
}));

const { handler } = await import("../src/summaryLambda.js");

describe("summary lambda handler", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, SUMMARY_BATCH_SIZE: "3" };
    summarizePendingVideos.mockResolvedValue([
      { videoId: "v1", status: "reported" },
      { videoId: "v2", status: "failed" },
    ]);
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("SUMMARY_BATCH_SIZE件まで要約し、成功と失敗の件数を返す", async () => {
    const result = await handler();

    expect(summarizePendingVideos).toHaveBeenCalledWith(expect.objectContaining({ maxVideosPerRun: 3 }));
    expect(result).toEqual({ reported: 1, failed: 1 });
  });

  it("SUMMARY_BATCH_SIZEが未設定なら5件にする", async () => {
    delete process.env.SUMMARY_BATCH_SIZE;

    await handler();

    expect(summarizePendingVideos).toHaveBeenCalledWith(expect.objectContaining({ maxVideosPerRun: 5 }));
  });
});
