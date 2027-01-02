// LLMへの入力サイズを制御するため、概要欄をこの文字数までに切り詰める
// （YouTubeの概要欄の上限は5,000文字）。
const MAX_DESCRIPTION_CHARS = 5000;

const SYSTEM_PROMPT = `あなたはYouTube動画のタイトルと概要欄から、動画の内容を要約するアシスタントです。
以下のJSON形式のみで出力してください（説明文・コードブロック記法は不要）。
{"summary": ["1行目", "2行目", "3行目"], "importance": 1-5の整数, "recommendation": 1-5の整数, "tags": ["タグ1", "タグ2"]}
- summary: 動画内容の要約（最大3行）。タイトルと概要欄に書かれていないことは推測で補わないこと。概要欄が空・短い・宣伝だけの場合は、分かる範囲の1行にすること
- importance: 情報としての重要度（5段階、5が最重要）
- recommendation: ユーザーが実際に動画を視聴する価値（5段階、5が最も推奨）
- tags: 動画のジャンル・トピックを表す短い名詞句のタグを1〜3個。他の動画とも比較しやすいよう、一般的で簡潔な表現（例:「ゲーム実況」「料理」「ニュース解説」）を使い、同じ意味のタグは常に同じ表記に統一すること`;

const GEMINI_MODEL = "gemini-2.5-flash";

// パース失敗時にログへ残す応答本文の最大文字数。全文だとCloudWatch Logsを
// 圧迫しうるため、先頭のみ残す（issue #207）。
const MAX_LOGGED_RESPONSE_CHARS = 500;

const FALLBACK_SUMMARY = "概要欄の情報が少ないため、要約できませんでした";

// 材料が少ない動画では、LLMが要約や点数を欠いて返すことがある。
// 通知文の組み立てが失敗しないよう、ここで形を整える。
function normalizeSummary(summary) {
  const lines = (Array.isArray(summary) ? summary : [summary]).filter((line) => typeof line === "string" && line.trim());
  return lines.length > 0 ? lines : [FALLBACK_SUMMARY];
}

function normalizeScore(score) {
  return Math.min(5, Math.max(1, Math.round(Number(score)) || 1));
}

export async function summarizeVideo(title, description, apiKey, { fetchImpl = fetch, logger = console } = {}) {
  const truncated = description.slice(0, MAX_DESCRIPTION_CHARS);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ parts: [{ text: `動画タイトル: ${title}\n\n概要欄:\n${truncated || "(なし)"}` }] }],
      generationConfig: { responseMimeType: "application/json" },
    }),
  });
  if (!res.ok) {
    throw new Error(`LLM summarize failed: ${res.status}`);
  }
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    // 原因調査のため、応答本文の先頭をログへ残してから再throwする（issue #207）。
    // APIキーはURL側にあり応答本文には含まれない。
    logger.error(
      `LLM応答のJSONパースに失敗しました（全${text.length}文字、先頭${MAX_LOGGED_RESPONSE_CHARS}文字）: ${text.slice(0, MAX_LOGGED_RESPONSE_CHARS)}`,
    );
    throw error;
  }
  return {
    summary: normalizeSummary(parsed.summary),
    importance: normalizeScore(parsed.importance),
    recommendation: normalizeScore(parsed.recommendation),
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
  };
}
