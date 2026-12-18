import { VIDEO_STATUS } from "./lib/dynamoStore.js";
import { summarizeTranscript } from "./lib/summarize.js";
import { buildNotificationText, notifyLine } from "./lib/line.js";
import { reportToJobSummary } from "./lib/report.js";

// AWSからYouTubeへの直接アクセスはHTTP 429で恒常的にブロックされるため、字幕取得自体は
// 自宅Raspberry Pi（家庭用IP）に委ねる。Raspberry Piは本モジュールが提供するAPIを介して
// (1) 未処理動画一覧を取得し、(2) 取得した字幕（または「字幕なし」）を送信する。

// クライアント起因の入力検証エラー。Lambda側で400へマッピングし、
// サーバー側異常（500）と監視上区別できるようにする（issue #203）。
export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
}

// リトライ方針（issue #199）。一時障害でFAILEDになった動画と、字幕が後から
// 生成されるTRANSCRIPT_NOT_FOUNDの動画を、間隔を空けて再処理対象へ戻す。
// 無制限に繰り返さないよう回数上限を設け、上限到達後はその状態で確定する。
// FAILEDは一時障害からの回復を待つため6時間から倍々に延ばし（上限7日）、
// TRANSCRIPT_NOT_FOUNDは字幕生成を待つため72時間間隔にする。
export const RETRY_POLICY = {
  [VIDEO_STATUS.FAILED]: { maxRetries: 5, baseIntervalMs: 6 * 60 * 60 * 1000, maxIntervalMs: 7 * 24 * 60 * 60 * 1000 },
  [VIDEO_STATUS.TRANSCRIPT_NOT_FOUND]: { maxRetries: 3, baseIntervalMs: 72 * 60 * 60 * 1000, maxIntervalMs: 72 * 60 * 60 * 1000 },
};

function retryDue(item, now) {
  const policy = RETRY_POLICY[item.status];
  if (!policy) return false;
  const retryCount = item.retryCount ?? 0;
  if (retryCount >= policy.maxRetries) return false;
  const updatedAt = Date.parse(item.updatedAt ?? "");
  if (Number.isNaN(updatedAt)) return true; // 旧レコードは十分古いものとして扱う
  const interval = Math.min(policy.baseIntervalMs * 2 ** Math.max(retryCount - 1, 0), policy.maxIntervalMs);
  return now - updatedAt >= interval;
}

// Raspberry Piへ渡す未処理動画一覧を返す。PENDINGに加え、リトライ時期が
// 来たFAILED / TRANSCRIPT_NOT_FOUNDも含める（PENDINGを優先する）。
export async function getPendingVideos({ store, maxVideosPerRun = Infinity, now = Date.now() }) {
  const [pending, failed, notFound] = await Promise.all([
    store.loadByStatus(VIDEO_STATUS.PENDING),
    store.loadByStatus(VIDEO_STATUS.FAILED),
    store.loadByStatus(VIDEO_STATUS.TRANSCRIPT_NOT_FOUND),
  ]);
  const retries = [...failed, ...notFound]
    .filter((item) => retryDue(item, now))
    .sort((a, b) => String(a.updatedAt ?? "").localeCompare(String(b.updatedAt ?? "")));
  return [...pending, ...retries].slice(0, maxVideosPerRun);
}

// frontend（ブラウザ）から動画タップ時に呼ばれる、処理状態・要約の読み取り専用参照。
// 認証不要（読み取り専用の非秘匿データのため）。未登録の動画にはnullを返す。
export async function getVideoDetail({ store, videoId }) {
  const item = await store.getStatus(videoId);
  if (!item) {
    return null;
  }
  const { status, channelName, title, publishedAt, summary, tags } = item;
  return { videoId, status, channelName, title, publishedAt, summary: summary ?? null, tags: tags ?? [] };
}

// 動画一覧画面でのタグ絞り込み用に、複数動画の処理状態・タグをまとめて取得する。
// getVideoDetailと同様、認証不要の読み取り専用参照。未登録のvideoIdは結果に含めない。
export async function getVideosByIds({ store, videoIds }) {
  const details = await Promise.all(videoIds.map((videoId) => getVideoDetail({ store, videoId })));
  return details.filter((detail) => detail !== null);
}

// Raspberry Piから送られた字幕取得結果を受け取り、要約・LINE通知・状態更新まで行う。
// status: "NOT_FOUND"（字幕が存在しない）が明示された場合、またはtranscriptが無い場合は
// TRANSCRIPT_NOT_FOUNDとして記録する。
function assertValidTranscriptInput({ videoId, transcript, status }) {
  if (typeof videoId !== "string" || !videoId) {
    throw new ValidationError("videoId is required");
  }
  if (transcript !== undefined && transcript !== null && typeof transcript !== "string") {
    throw new ValidationError("transcript must be a string");
  }
  if (status !== undefined && status !== null && typeof status !== "string") {
    throw new ValidationError("status must be a string");
  }
}

export async function submitTranscriptResult({ store, env, deps = {}, logger = console, videoId, transcript, status }) {
  assertValidTranscriptInput({ videoId, transcript, status });

  const item = await store.getStatus(videoId);
  if (!item) {
    return { videoId, status: "not_registered" };
  }
  const { channelName, title, publishedAt, description } = item;

  if (status === "NOT_FOUND" || !transcript) {
    await store.setStatus(videoId, VIDEO_STATUS.TRANSCRIPT_NOT_FOUND, {
      channelName, title, publishedAt, description, retryCount: (item.retryCount ?? 0) + 1,
    });
    return { videoId, status: "not_found" };
  }

  try {
    const { tags, ...summary } = await summarizeTranscript(title, description ?? "", transcript, env.GEMINI_API_KEY, deps);
    const text = buildNotificationText(channelName, { videoId, title }, summary);
    await reportToJobSummary(text, deps);

    const lineConfigured = Boolean(env.LINE_CHANNEL_ACCESS_TOKEN && env.LINE_USER_ID);
    if (lineConfigured) {
      await notifyLine(text, env.LINE_CHANNEL_ACCESS_TOKEN, env.LINE_USER_ID, deps);
    } else {
      logger.warn?.(`[${videoId}] LINE_CHANNEL_ACCESS_TOKEN/LINE_USER_ID未設定のためLINE通知をスキップしました`);
    }

    await store.setStatus(videoId, VIDEO_STATUS.COMPLETED, { channelName, title, publishedAt, summary, tags });
    return { videoId, status: "reported", lineNotified: lineConfigured };
  } catch (error) {
    logger.error(`[${videoId}] 処理に失敗しました: ${error.message}`);
    await store
      .setStatus(videoId, VIDEO_STATUS.FAILED, {
        channelName, title, publishedAt, description, error: error.message, retryCount: (item.retryCount ?? 0) + 1,
      })
      .catch(() => {});
    return { videoId, status: "failed", error: error.message };
  }
}
