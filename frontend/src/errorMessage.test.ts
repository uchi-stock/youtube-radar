import { describe, expect, it } from "vitest";
import { toErrorMessage } from "./errorMessage";

describe("toErrorMessage", () => {
  it("Errorはmessageを返す", () => {
    expect(toErrorMessage(new Error("失敗しました"))).toBe("失敗しました");
  });
  it("Error以外は文字列化する", () => {
    expect(toErrorMessage("文字列のエラー")).toBe("文字列のエラー");
    expect(toErrorMessage(404)).toBe("404");
    expect(toErrorMessage(null)).toBe("null");
  });
});
