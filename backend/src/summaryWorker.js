import { VIDEO_STATUS } from "./lib/dynamoStore.js";
import { summarizeVideo } from "./lib/summarize.js";
import { buildNotificationText, notifyLine } from "./lib/line.js";
import { reportToJobSummary } from "./lib/report.js";

// 未処理の動画を、タイトルと概要欄だけで要約してLINEへ通知する。
// 字幕はデータセンターIPからも家庭用IPからも取得できないため、使わない（issue #164）。

// リトライ方針（issue #199）。一時障害でFAILEDになった動画を、間隔を空けて
// 再処理対象へ戻す。無制限に繰り返さないよう回数上限を設け、上限到達後はその状態で確定する。
// FAILEDは一時障害からの回復を待つため6時間から倍々に延ばす（上限7日）。
// TRANSCRIPT_NOT_FOUNDは字幕を使っていた頃の旧レコード向けで、新しくは記録しない。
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

// 要約対象の動画一覧を返す。PENDINGに加え、リトライ時期が来た
// FAILED / TRANSCRIPT_NOT_FOUNDも含める（PENDINGを優先する）。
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

// 1件の失敗は例外にせず、FAILEDとして記録して呼び出し元へ返す。
async function summarizeOne({ store, env, deps, logger, item }) {
  const { videoId, channelName, title, publishedAt, description } = item;
  try {
    const { tags, ...summary } = await summarizeVideo(title, description ?? "", env.GEMINI_API_KEY, deps);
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
      .catch((storeError) => logger.error(`[${videoId}] FAILEDの記録に失敗しました: ${storeError.message}`));
    return { videoId, status: "failed", error: error.message };
  }
}

export async function summarizePendingVideos({ store, env, deps = {}, logger = console, maxVideosPerRun }) {
  const items = await getPendingVideos({ store, maxVideosPerRun });
  const results = [];
  for (const item of items) {
    results.push(await summarizeOne({ store, env, deps, logger, item }));
  }
  return results;
}
