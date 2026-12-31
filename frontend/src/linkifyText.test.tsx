import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { linkifyText } from "./linkifyText";

describe("linkifyText", () => {
  it("URLを含まないテキストはそのまま返す", () => {
    const { container } = render(<>{linkifyText("概要文だけ")}</>);

    expect(container.textContent).toBe("概要文だけ");
    expect(container.querySelector("a")).toBeNull();
  });

  it("文中のURLをクリック可能なリンクに変換する", () => {
    const { container } = render(<>{linkifyText("配信者のXはこちら https://x.com/example です")}</>);

    const link = container.querySelector("a");
    expect(link).not.toBeNull();
    expect(link).toHaveAttribute("href", "https://x.com/example");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(container.textContent).toBe("配信者のXはこちら https://x.com/example です");
  });

  it("URL直後の日本語の句読点・括弧はリンクに含めない", () => {
    const { container } = render(
      <>{linkifyText("詳細はこちら https://example.com/path。次は（https://example.com/a）です")}</>,
    );

    const links = container.querySelectorAll("a");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "https://example.com/path");
    expect(links[1]).toHaveAttribute("href", "https://example.com/a");
    expect(container.textContent).toBe(
      "詳細はこちら https://example.com/path。次は（https://example.com/a）です",
    );
  });

  it("文末のピリオドや対応の無い閉じ括弧は外し、URL内の括弧は残す", () => {
    const { container } = render(
      <>
        {linkifyText(
          "see https://example.com/a. (https://example.com/b) https://example.com/wiki/X_(y)",
        )}
      </>,
    );

    const links = container.querySelectorAll("a");
    expect(links).toHaveLength(3);
    expect(links[0]).toHaveAttribute("href", "https://example.com/a");
    expect(links[1]).toHaveAttribute("href", "https://example.com/b");
    expect(links[2]).toHaveAttribute("href", "https://example.com/wiki/X_(y)");
  });

  it("複数のURLをそれぞれリンクに変換する", () => {
    const { container } = render(<>{linkifyText("https://a.example と https://b.example")}</>);

    const links = container.querySelectorAll("a");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "https://a.example");
    expect(links[1]).toHaveAttribute("href", "https://b.example");
  });
});
