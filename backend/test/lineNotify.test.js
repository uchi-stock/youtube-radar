import { describe, expect, it, vi } from "vitest";
import { notifyLine } from "../src/lib/line.js";

describe("notifyLine", () => {
  it("LINEのpush APIへ宛先と本文をJSONで送る", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200 });

    await notifyLine("新着動画の通知", "token-123", "user-456", { fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.line.me/v2/bot/message/push");
    expect(options.method).toBe("POST");
    expect(options.headers["content-type"]).toBe("application/json");
    expect(options.headers.authorization).toBe("Bearer token-123");
    expect(JSON.parse(options.body)).toEqual({
      to: "user-456",
      messages: [{ type: "text", text: "新着動画の通知" }],
    });
  });

  it("LINE APIが失敗を返したらステータス付きでエラーを投げる", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 401 });

    await expect(notifyLine("本文", "token", "user", { fetchImpl })).rejects.toThrow(
      "LINE notify failed: 401",
    );
  });

  it("通信自体が失敗したらそのエラーをそのまま伝える", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("network down"));

    await expect(notifyLine("本文", "token", "user", { fetchImpl })).rejects.toThrow("network down");
  });
});
