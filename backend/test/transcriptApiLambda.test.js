import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/dynamoStore.js", async () => {
  const actual = await vi.importActual("../src/lib/dynamoStore.js");
  return { ...actual, createStore: vi.fn() };
});
vi.mock("../src/transcriptApi.js", () => ({
  getVideoDetail: vi.fn(async ({ videoId }) =>
    videoId === "v1" ? { videoId: "v1", status: "COMPLETED", summary: { summary: ["a"] }, tags: ["ゲーム実況"] } : null,
  ),
  getVideosByIds: vi.fn(async ({ videoIds }) =>
    videoIds.filter((id) => id === "v1").map((id) => ({ videoId: id, status: "COMPLETED", tags: ["ゲーム実況"] })),
  ),
}));

const { createStore } = await import("../src/lib/dynamoStore.js");
const { getVideoDetail, getVideosByIds } = await import("../src/transcriptApi.js");
const { handler } = await import("../src/transcriptApiLambda.js");

describe("transcriptApiLambda", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, PROCESSED_VIDEOS_TABLE: "table" };
    createStore.mockReturnValue({});
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.clearAllMocks();
  });

  it.each([
    ["GET", "/pending"],
    ["POST", "/transcripts"],
    ["GET", "/unknown"],
  ])("%s %sは404を返す（字幕取得用のAPIは廃止した）", async (method, path) => {
    const res = await handler({ headers: {}, requestContext: { http: { method } }, rawPath: path });

    expect(res.statusCode).toBe(404);
  });

  it("GET /videos/{videoId}は認証なしで呼べる（公開エンドポイント）", async () => {
    const res = await handler({
      headers: {},
      requestContext: { http: { method: "GET" } },
      rawPath: "/videos/v1",
      pathParameters: { videoId: "v1" },
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({
      videoId: "v1",
      status: "COMPLETED",
      summary: { summary: ["a"] },
      tags: ["ゲーム実況"],
    });
    expect(getVideoDetail).toHaveBeenCalledWith(expect.objectContaining({ videoId: "v1" }));
  });

  it("GET /videos/{videoId}で未登録の場合は404を返す", async () => {
    const res = await handler({
      headers: {},
      requestContext: { http: { method: "GET" } },
      rawPath: "/videos/unknown",
      pathParameters: { videoId: "unknown" },
    });

    expect(res.statusCode).toBe(404);
  });

  it("GET /videosは認証なしで呼べ、idsをカンマ区切りで渡してgetVideosByIdsを呼ぶ（公開エンドポイント）", async () => {
    const res = await handler({
      headers: {},
      requestContext: { http: { method: "GET" } },
      rawPath: "/videos",
      queryStringParameters: { ids: "v1, v2" },
    });

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ videos: [{ videoId: "v1", status: "COMPLETED", tags: ["ゲーム実況"] }] });
    expect(getVideosByIds).toHaveBeenCalledWith(expect.objectContaining({ videoIds: ["v1", "v2"] }));
  });

  it("GET /videosでids未指定の場合は空配列を渡す", async () => {
    const res = await handler({
      headers: {},
      requestContext: { http: { method: "GET" } },
      rawPath: "/videos",
    });

    expect(res.statusCode).toBe(200);
    expect(getVideosByIds).toHaveBeenCalledWith(expect.objectContaining({ videoIds: [] }));
  });

  it("POST /client-errorsは認証なしで受け取り、構造化ログへ残す（issue #198）", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handler({
      headers: {},
      requestContext: { http: { method: "POST" } },
      rawPath: "/client-errors",
      body: JSON.stringify({ message: "boom", path: "/", extra: "drop" }),
    });
    expect(res.statusCode).toBe(204);
    const logged = JSON.parse(spy.mock.calls[0][0]);
    expect(logged).toEqual({ event: "client_error", message: "boom", path: "/" });
    spy.mockRestore();
  });

  it("POST /client-errorsはmessageが無いと400を返す", async () => {
    const res = await handler({
      headers: {},
      requestContext: { http: { method: "POST" } },
      rawPath: "/client-errors",
      body: JSON.stringify({ path: "/" }),
    });
    expect(res.statusCode).toBe(400);
  });
});
