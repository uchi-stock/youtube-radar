import { describe, expect, it, vi } from "vitest";

// sanitizeClientError自体は純粋な整形処理のため、Lambdaの依存（DynamoDB・
// transcriptApi）は読み込まずにモックへ置き換える。
vi.mock("../src/lib/dynamoStore.js", () => ({ createStore: vi.fn() }));
vi.mock("../src/transcriptApi.js", () => ({
  ValidationError: class ValidationError extends Error {},
  getPendingVideos: vi.fn(),
  getVideoDetail: vi.fn(),
  getVideosByIds: vi.fn(),
  submitTranscriptResult: vi.fn(),
}));

const { sanitizeClientError } = await import("../src/transcriptApiLambda.js");

describe("sanitizeClientError（#198）", () => {
  it("messageが無い・空・文字列でない場合はnullを返す", () => {
    expect(sanitizeClientError(null)).toBeNull();
    expect(sanitizeClientError({})).toBeNull();
    expect(sanitizeClientError({ message: "" })).toBeNull();
    expect(sanitizeClientError({ message: 123 })).toBeNull();
  });

  it("許可した項目だけを残し、余分な項目は落とす", () => {
    const report = sanitizeClientError({
      message: "boom",
      stack: "at App",
      componentStack: "in App",
      path: "/videos",
      userAgent: "secret-ish",
      nested: { a: 1 },
    });
    expect(report).toEqual({
      message: "boom",
      stack: "at App",
      componentStack: "in App",
      path: "/videos",
    });
  });

  it("文字列でない任意項目はundefinedにする", () => {
    const report = sanitizeClientError({ message: "boom", stack: 42, path: null });
    expect(report.message).toBe("boom");
    expect(report.stack).toBeUndefined();
    expect(report.path).toBeUndefined();
  });

  it("各項目を上限の長さで切り詰める（ログ汚染・過大ペイロード防止）", () => {
    const report = sanitizeClientError({
      message: "m".repeat(600),
      stack: "s".repeat(5000),
      componentStack: "c".repeat(3000),
      path: "p".repeat(300),
    });
    expect(report.message).toHaveLength(500);
    expect(report.stack).toHaveLength(4000);
    expect(report.componentStack).toHaveLength(2000);
    expect(report.path).toHaveLength(200);
  });
});
