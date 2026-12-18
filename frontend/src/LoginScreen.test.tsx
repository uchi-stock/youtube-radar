import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoginScreen from "./LoginScreen";

describe("LoginScreen", () => {
  it("初回は説明とGoogleログインボタンを出し、押すと通知する", () => {
    const onLogin = vi.fn();
    render(<LoginScreen status="idle" returningUser={null} errorMessage={null} onLogin={onLogin} />);
    expect(screen.getByText(/登録チャンネル一覧/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Googleでログイン" }));
    expect(onLogin).toHaveBeenCalledTimes(1);
  });

  it("再訪問時は名前を出して「ログインを再開」にする（#109）", () => {
    render(
      <LoginScreen
        status="idle"
        returningUser={{ name: "山田", picture: "https://example.test/p.png" }}
        errorMessage={null}
        onLogin={vi.fn()}
      />,
    );
    expect(screen.getByText("おかえりなさい、山田さん")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ログインを再開" })).toBeInTheDocument();
  });

  it("読み込み中はボタンを無効にし、エラー時は理由を出す", () => {
    const { rerender } = render(
      <LoginScreen status="loading" returningUser={null} errorMessage={null} onLogin={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "読み込み中..." })).toBeDisabled();
    rerender(
      <LoginScreen status="error" returningUser={null} errorMessage="失敗しました" onLogin={vi.fn()} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("失敗しました");
  });

  it("ログイン済み（loaded）ではボタンも説明も出さない", () => {
    render(
      <LoginScreen
        status="loaded"
        returningUser={{ name: "山田", picture: "https://example.test/p.png" }}
        errorMessage={null}
        onLogin={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/おかえりなさい/)).toBeNull();
  });
});
