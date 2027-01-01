import { summarizePendingVideos } from "./summaryWorker.js";
import { createStore } from "./lib/dynamoStore.js";

// 要約用Lambda。discoverが登録した未処理の動画を、少しずつ要約して通知する。
export async function handler() {
  const store = createStore(process.env.PROCESSED_VIDEOS_TABLE);
  const results = await summarizePendingVideos({
    store,
    env: process.env,
    maxVideosPerRun: Number(process.env.SUMMARY_BATCH_SIZE ?? 5),
  });

  const reported = results.filter((result) => result.status === "reported").length;
  const failed = results.length - reported;
  console.log(`要約結果: 成功${reported}件、失敗${failed}件`);
  return { reported, failed };
}
