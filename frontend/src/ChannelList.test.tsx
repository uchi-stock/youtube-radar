import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ChannelList from "./ChannelList";
import type { SubscribedChannel } from "./youtubeApi";

const channels: SubscribedChannel[] = [
  { channelId: "ch-1", title: "チャンネルA", thumbnailUrl: "https://example.test/a.png" },
  { channelId: "ch-2", title: "チャンネルB", thumbnailUrl: "" },
];

describe("ChannelList", () => {
  it("件数とチャンネル名を表示し、サムネイルはあるときだけ出す", () => {
    const { container } = render(<ChannelList channels={channels} onSelectChannel={vi.fn()} />);
    expect(screen.getByText("登録チャンネル: 2件")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /チャンネルA/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /チャンネルB/ })).toBeInTheDocument();
    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("src", "https://example.test/a.png");
  });

  it("チャンネルを押すとそのチャンネルで通知する", () => {
    const onSelectChannel = vi.fn();
    render(<ChannelList channels={channels} onSelectChannel={onSelectChannel} />);
    fireEvent.click(screen.getByRole("button", { name: /チャンネルB/ }));
    expect(onSelectChannel).toHaveBeenCalledTimes(1);
    expect(onSelectChannel).toHaveBeenCalledWith(channels[1]);
  });

  it("0件でも件数だけを表示する", () => {
    render(<ChannelList channels={[]} onSelectChannel={vi.fn()} />);
    expect(screen.getByText("登録チャンネル: 0件")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
