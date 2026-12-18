import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary.tsx";

function Boom(): never {
  throw new Error("boom");
}

describe("ErrorBoundary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("子コンポーネントの例外を捕捉してフォールバックを表示する", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText("エラーが発生しました")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "再読み込み" })).toBeInTheDocument();
  });

  it("例外が無ければ子をそのまま表示する", () => {
    render(
      <ErrorBoundary>
        <p>通常表示</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("通常表示")).toBeInTheDocument();
  });
});
