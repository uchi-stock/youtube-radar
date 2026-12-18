import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UserMenu from "./UserMenu";
import type { GoogleUserInfo } from "./googleUserInfo";

// ShareButtonはdev-standardsのsymlink先にある共有部品のため、
// ここでは表示だけの代用品に差し替えてUserMenu自体の動きを見る
vi.mock("./ShareButton", () => ({
  default: ({ label }: { label: string }) => <button type="button">{label}</button>,
}));

const userInfo: GoogleUserInfo = {
  name: "テストユーザー",
  picture: "https://example.test/avatar.png",
};

describe("UserMenu", () => {
  it("閉じている間はアイコンだけを表示し、押すと開閉を通知する", () => {
    const onToggle = vi.fn();
    render(<UserMenu userInfo={userInfo} isOpen={false} onToggle={onToggle} onLogout={vi.fn()} />);
    expect(screen.getByRole("img", { name: "テストユーザー" })).toHaveAttribute(
      "src",
      "https://example.test/avatar.png",
    );
    expect(screen.queryByRole("button", { name: "ログアウト" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("img", { name: "テストユーザー" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("開いている間はログアウトと共有を表示し、ログアウトを通知する", () => {
    const onLogout = vi.fn();
    render(<UserMenu userInfo={userInfo} isOpen onToggle={vi.fn()} onLogout={onLogout} />);
    expect(screen.getByRole("button", { name: "アプリリンクを共有" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
