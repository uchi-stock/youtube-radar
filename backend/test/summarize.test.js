import { describe, expect, it, vi } from "vitest";
import { summarizeVideo } from "../src/lib/summarize.js";

describe("summarizeVideo", () => {
  it("Gemini APIへタイトル・概要欄を渡し、JSON応答から要約・重要度・視聴推奨度・タグを取り出す", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: ["要点1", "要点2", "要点3"],
                    importance: 3,
                    recommendation: 4,
                    tags: ["ゲーム実況", "雑談"],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const result = await summarizeVideo("タイトル", "概要欄本文", "gemini-key", { fetchImpl });

    expect(result).toEqual({
      summary: ["要点1", "要点2", "要点3"],
      importance: 3,
      recommendation: 4,
      tags: ["ゲーム実況", "雑談"],
    });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect(url).toContain("key=gemini-key");
    expect(JSON.parse(options.body).generationConfig).toEqual({ responseMimeType: "application/json" });
    expect(JSON.parse(options.body).contents[0].parts[0].text).toContain("概要欄本文");
    expect(JSON.parse(options.body).contents[0].parts[0].text).not.toContain("文字起こし");
  });

  it("応答にtagsが含まれない場合は空配列にする", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          { content: { parts: [{ text: JSON.stringify({ summary: ["要点1"], importance: 3, recommendation: 4 }) }] } },
        ],
      }),
    });

    const result = await summarizeVideo("タイトル", "概要欄", "key", { fetchImpl });

    expect(result.tags).toEqual([]);
  });

  it("概要欄が空文字列でも動作する", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          { content: { parts: [{ text: JSON.stringify({ summary: ["要点1"], importance: 3, recommendation: 4 }) }] } },
        ],
      }),
    });

    await summarizeVideo("タイトル", "", "key", { fetchImpl });

    const [, options] = fetchImpl.mock.calls[0];
    expect(JSON.parse(options.body).contents[0].parts[0].text).toContain("(なし)");
  });

  it("JSONパース失敗時は応答本文の先頭をログへ残して再throwする（issue #207）", async () => {
    const longText = `説明文です。${"あ".repeat(600)}`;
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: longText }] } }] }),
    });
    const logger = { error: vi.fn() };

    await expect(
      summarizeVideo("タイトル", "概要欄", "key", { fetchImpl, logger }),
    ).rejects.toThrow();

    expect(logger.error).toHaveBeenCalledTimes(1);
    const logged = logger.error.mock.calls[0][0];
    expect(logged).toContain("説明文です。");
    expect(logged).toContain(`全${longText.length}文字`);
    // 先頭500文字までしか残さない
    expect(logged.length).toBeLessThan(longText.length);
  });

  it("APIエラー時は例外を投げる", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 500 });

    await expect(summarizeVideo("タイトル", "概要欄", "key", { fetchImpl })).rejects.toThrow(
      "LLM summarize failed: 500",
    );
  });

  function llmReturning(payload) {
    return vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
    });
  }

  it("材料が少なく要約や点数が欠けた応答でも、通知できる形に整える", async () => {
    const result = await summarizeVideo("タイトル", "", "key", { fetchImpl: llmReturning({ summary: [] }) });

    expect(result).toEqual({
      summary: ["概要欄の情報が少ないため、要約できませんでした"],
      importance: 1,
      recommendation: 1,
      tags: [],
    });
  });

  it("文字列の要約は1行にし、範囲外の点数は1〜5に収める", async () => {
    const fetchImpl = llmReturning({ summary: "要点", importance: -1, recommendation: 9.6, tags: "雑談" });

    const result = await summarizeVideo("タイトル", "短い", "key", { fetchImpl });

    expect(result).toEqual({ summary: ["要点"], importance: 1, recommendation: 5, tags: [] });
  });

  it("長すぎる概要欄は切り詰めて送る", async () => {
    const fetchImpl = llmReturning({ summary: ["要点"] });

    await summarizeVideo("タイトル", "あ".repeat(6000), "key", { fetchImpl });

    const prompt = JSON.parse(fetchImpl.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(prompt.length).toBeLessThan(5100);
  });
});
