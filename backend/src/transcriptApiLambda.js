import { timingSafeEqual } from "node:crypto";
import { createStore } from "./lib/dynamoStore.js";
import { getPendingVideos, getVideoDetail, getVideosByIds, submitTranscriptResult, ValidationError } from "./transcriptApi.js";

// GET /videos?ids=...で一度に問い合わせられる件数の上限。認証不要の公開エンドポイントのため、
// 過大なリクエストによるDynamoDB読み取りコスト・レイテンシの増大を避ける。
const MAX_BULK_VIDEO_IDS = 50;

function jsonResponse(statusCode, body) {
  return { statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

// Raspberry Piからのリクエストのみ受け付ける。APIキー（共有シークレット）はx-api-keyヘッダーで
// 検証する。APIキー自体はログへ出力しない。
function isAuthorized(event) {
  const headers = event.headers ?? {};
  const apiKey = headers["x-api-key"] ?? headers["X-Api-Key"];
  const expected = process.env.PI_API_KEY;
  if (!expected || typeof apiKey !== "string") {
    return false;
  }
  const apiKeyBuffer = Buffer.from(apiKey);
  const expectedBuffer = Buffer.from(expected);
  return apiKeyBuffer.length === expectedBuffer.length && timingSafeEqual(apiKeyBuffer, expectedBuffer);
}

// GET /videos・GET /videos/{videoId}は、frontendがブラウザから直接呼ぶ読み取り専用の公開
// エンドポイント（処理状態・要約・タグのみを返す非秘匿データのため）。他のパスはRaspberry Pi
// 専用のため認証が必須。
function isPublicPath(method, path) {
  return method === "GET" && (path === "/videos" || path.startsWith("/videos/"));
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

async function handleGetPending(store) {
  const videos = await getPendingVideos({
    store,
    maxVideosPerRun: Number(process.env.TRANSCRIPT_BATCH_SIZE ?? 5),
  });
  return jsonResponse(200, { videos });
}

async function handlePostTranscript(event, store) {
  let body;
  try {
    body = JSON.parse(event.body ?? "{}");
  } catch {
    return jsonResponse(400, { error: "invalid JSON body" });
  }
  let result;
  try {
    result = await submitTranscriptResult({
      store,
      env: process.env,
      videoId: body.videoId,
      transcript: body.transcript,
      status: body.status,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return jsonResponse(400, { error: error.message });
    }
    throw error;
  }
  if (result.status === "not_registered") {
    return jsonResponse(404, result);
  }
  return jsonResponse(result.status === "failed" ? 500 : 200, result);
}

export async function handler(event) {
  const method = event.requestContext?.http?.method;
  const path = event.rawPath;

  if (!isPublicPath(method, path) && !isAuthorized(event)) {
    return jsonResponse(401, { error: "unauthorized" });
  }

  const store = createStore(process.env.PROCESSED_VIDEOS_TABLE);

  if (method === "GET" && path === "/videos") {
    return handleListVideos(event, store);
  }
  if (method === "GET" && path.startsWith("/videos/")) {
    return handleGetVideoDetail(event, store);
  }
  if (method === "GET" && path === "/pending") {
    return handleGetPending(store);
  }
  if (method === "POST" && path === "/transcripts") {
    return handlePostTranscript(event, store);
  }

  return jsonResponse(404, { error: "not found" });
}
