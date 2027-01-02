// frontend向けの読み取り専用の参照。要約の作成はsummaryWorker.jsが行う。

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
