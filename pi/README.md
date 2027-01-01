# youtube-radar Raspberry Pi連携スクリプト（廃止）

**このスクリプトは廃止した。新しくセットアップしない（Issue #164）。**

Raspberry Pi（家庭用回線）とヘッドレスブラウザを使っても、YouTubeの字幕取得はブロックされた。
そのため字幕取得を諦め、AWS上で動画のタイトルと概要欄だけから要約する構成へ変えた。
このスクリプトが呼んでいた`GET /pending`と`POST /transcripts`は削除済みである。

稼働中のRaspberry Piがある場合、cronを残していても呼び出しが失敗するだけで、要約や通知に影響はない。
止めるときは、Raspberry Piの電源を切るか、`crontab -e`で`run.sh`の行を削除する。

このディレクトリは、CI（`.github/workflows/ci.yml`の`packages`入力）がテスト対象にしているため残している。
CIの設定から外したあとで削除する（`.github/pending-workflow-patches/164.patch`を参照）。
