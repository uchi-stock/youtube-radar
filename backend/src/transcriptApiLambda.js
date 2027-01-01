import { createStore } from "./lib/dynamoStore.js";
import { getVideoDetail, getVideosByIds } from "./transcriptApi.js";

// frontendがブラウザから直接呼ぶ公開エンドポイントのみを扱う（認証なし）。
// 扱うのは非秘匿の参照（処理状態・要約・タグ）と、クライアントの例外報告だけである。

// GET /videos?ids=...で一度に問い合わせられる件数の上限。認証不要の公開エンドポイントのため、
// 過大なリクエストによるDynamoDB読み取りコスト・レイテンシの増大を避ける。
const MAX_BULK_VIDEO_IDS = 50;

function jsonResponse(statusCode, body) {
  return { statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

// frontendのErrorBoundaryが捕捉した例外を受け取り、CloudWatch Logsへ構造化ログとして残す
// （issue #198）。認証不要の公開エンドポイントのため、受け取る項目と長さを制限し、
// ログ汚染・過大なペイロードを防ぐ。個人情報は送らない前提で、URLはパス部分だけ残す。
const CLIENT_ERROR_LIMITS = { message: 500, stack: 4000, componentStack: 2000, path: 200 };
export function sanitizeClientError(body) {
  if (!body || typeof body.message !== "string" || !body.message) return null;
  const pick = (key) => (typeof body[key] === "string" ? body[key].slice(0, CLIENT_ERROR_LIMITS[key]) : undefined);
  return { message: pick("message"), stack: pick("stack"), componentStack: pick("componentStack"), path: pick("path") };
}

function handleClientError(event) {
  let body;
  try {
    body = JSON.parse(event.body ?? "{}");
  } catch {
    return jsonResponse(400, { error: "invalid JSON body" });
  }
  const report = sanitizeClientError(body);
  if (!report) return jsonResponse(400, { error: "message is required" });
  console.error(JSON.stringify({ event: "client_error", ...report }));
  return { statusCode: 204, headers: {}, body: "" };
}

async function handleListVideos(event, store) {
  const idsParam = event.queryStringParameters?.ids ?? "";
  const videoIds = idsParam
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, MAX_BULK_VIDEO_IDS);
  const videos = await getVideosByIds({ store, videoIds });
  return jsonResponse(200, { videos });
}

async function handleGetVideoDetail(event, store) {
  const videoId = event.pathParameters?.videoId;
  const detail = await getVideoDetail({ store, videoId });
  if (!detail) {
    return jsonResponse(404, { error: "not_registered" });
  }
  return jsonResponse(200, detail);
}

export async function handler(event) {
  const method = event.requestContext?.http?.method;
  const path = event.rawPath;

  const store = createStore(process.env.PROCESSED_VIDEOS_TABLE);

  if (method === "GET" && path === "/videos") {
    return handleListVideos(event, store);
  }
  if (method === "GET" && path.startsWith("/videos/")) {
    return handleGetVideoDetail(event, store);
  }
  if (method === "POST" && path === "/client-errors") {
    return handleClientError(event);
  }

  return jsonResponse(404, { error: "not found" });
}
