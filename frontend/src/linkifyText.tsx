import type { ReactNode } from "react";

// 日本語の句読点・括弧はURLの一部ではないため、そこで区切る
// （「詳細はこちら https://example.com。」「（https://example.com）」等）
const URL_PATTERN = /(https?:\/\/[^\s<>"'、。！？：；（）「」『』【】〈〉《》…・]+)/g;

/** 文末の句読点や、対応する開き括弧の無い閉じ括弧をURLから外す */
function splitTrailingPunctuation(url: string): [string, string] {
  let end = url.length;
  while (end > 0) {
    const last = url[end - 1];
    if (".,;:!?".includes(last)) {
      end -= 1;
    } else if (last === ")" || last === "]" || last === "}") {
      const open = { ")": "(", "]": "[", "}": "{" }[last];
      const body = url.slice(0, end);
      if (body.split(open).length - 1 >= body.split(last).length - 1) break;
      end -= 1;
    } else {
      break;
    }
  }
  return [url.slice(0, end), url.slice(end)];
}

// プレーンテキスト中のURLをクリック可能なリンクに変換する。splitに渡す正規表現へ
// キャプチャグループを含めると、マッチした区切り文字（URL部分）も結果配列に含まれ、
// 奇数インデックスに来る仕様を利用している。
export function linkifyText(text: string): ReactNode[] {
  return text.split(URL_PATTERN).flatMap((part, i) => {
    if (i % 2 === 0) return [part];
    const [url, trailing] = splitTrailingPunctuation(part);
    return [
      <a key={i} href={url} target="_blank" rel="noopener noreferrer">
        {url}
      </a>,
      trailing,
    ];
  });
}
