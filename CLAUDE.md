@dev-standards/CLAUDE.md

# プロジェクト固有ルール（youtube-radar）

## 概要

お気に入りYouTubeチャンネルをAIが定期巡回し、新着動画の文字起こしをLLMで要約・重要度判定してLINEへ通知するアプリ。詳細な仕様・将来構想は[`docs/product-spec.md`](docs/product-spec.md)を参照する。

## 構成

- 対象パッケージ: `backend`（Node.js。定期巡回パイプライン本体）。加えて、自宅Raspberry Pi上で実行する字幕取得スクリプト`pi/`を持つ（字幕取得はヘッドレスブラウザ・Playwright/Chromiumで動画再生ページを開いて行う）。素朴なサーバーサイドfetchでは家庭用IPでもYouTube側のCookieセッション・bot対策を経由できずHTTP 429が継続することが確認された。そのため、以前の「依存パッケージ無し」方針から転換した（Issue #82・#118）。CIでは`c8`経由の`node --test`を実行してカバレッジ計測する。実機セットアップにはRaspberry Pi 4/5・メモリ4GB以上を推奨する。また、Googleログイン→登録チャンネル一覧表示用の`frontend/`を持つ（React 19 + Vite + TypeScript + Bootstrap 5.3）。バックエンドを介さない表示専用である（将来的な「誰でもアカウント設定して使える」構想の入り口、Issue #44・#45）。
- 実行基盤: AWS Lambda（EventBridge Schedule）。新着検知（`src/lambda.js`、6時間ごと）はAWS上で行う。字幕取得はAWS/GitHub Actions等データセンターIPからは恒常的にHTTP 429でブロックされることが判明した（Issue #16・#24）。そのため、自宅Raspberry Pi（家庭用IP）に委ねる。AWS側は`src/transcriptApi.js`/`src/transcriptApiLambda.js`（API Gateway HTTP API）を持つ。`GET /pending`・`POST /transcripts`でRaspberry Piとの連携APIのみを提供する。字幕取得自体は一切行わない（Issue #35）。IaCはOSLS（`backend/serverless.yml`、`osls`パッケージ）で管理する。dev-standards標準の`docs/nextjs-static-lambda-pattern.md`に準拠する。`.github/workflows/cd.yml`から`dev-standards`の`.github/actions/deploy-serverless`複合actionでデプロイする
- 動画単位のTranscript処理状態（`PENDING`/`PROCESSING`/`COMPLETED`/`TRANSCRIPT_NOT_FOUND`/`FAILED`）を持つ。DynamoDBで管理する（`backend/src/lib/dynamoStore.js`）
- CI: `.github/workflows/ci.yml`から`dev-standards/reusable-ci.yml`を呼び出す。`packages`入力（`backend`/`pi`/`frontend`の3要素）を使う。reusable-ci.ymlの固定2パッケージモード（`frontend_dir`/`backend_dir`入力）はfrontend/backendの2つしか扱えない。対応するジョブ名は`frontend-test`/`backend-test`である。`pi`を追加できない。そのため、`packages`入力によるmatrix構成（`package-test (backend)`等のジョブ名になる）を使っている。この結果、CI画面では`frontend-test`/`backend-test`固定ジョブが常にskipped表示になる。これは仕様通りの挙動であり不具合ではない。実体のテストは`package-test (backend)`で実行される。`package-test (pi)`でも実行される。または`package-test (frontend, ...)`で実行される
- チャンネル登録: 設定ファイルでの手動管理は行わない。frontendへのGoogleログインをトリガーに、そのアカウントのYouTubeチャンネル登録（サブスクライブ）一覧を取得する。取得した一覧は`POST /channels`（`backend/src/channelsApiLambda.js`）でDynamoDBへ永続化する。テーブルは`backend/src/lib/channelsStore.js`で管理する。ユーザーのメールアドレスをパーティションキーとし、各ユーザーは自分の行にのみ書き込む。`discover`Lambda（`backend/src/lambda.js`）はこのDynamoDBのチャンネル一覧を読んで新着検知する。そのため、backend側は継続的なOAuthリフレッシュトークンを保持しない（Issue #93）
- 処理済み動画管理: DynamoDB（`backend/src/lib/dynamoStore.js`。テーブル定義は`backend/serverless.yml`）
- 運用監視（サイレント障害検知、現在無効化中）: Raspberry Piが完全に停止・クラッシュするとAWS側へ一切ログが残らず検知できない問題への対策（Issue #122）。`transcriptApi` LambdaのInvocationsメトリクスに対するCloudWatch Alarmを発報する。想定される実行間隔を超えて呼び出しが無ければ異常とみなす（`TreatMissingData: breaching`）。発報後はSNS Topic（`OpsAlertTopic`）→`opsAlert` Lambda（`backend/src/opsAlertLambda.js`）を経由する。経由後、運用監視専用LINE Bot（dev-standards `shared/lambda/opsAlertNotifier.js`参照）へ通知する設計である。詳細は`docs/ops-monitoring-pattern.md`を参照する。ただしデプロイ用IAMユーザーにSNS関連の権限が無く`deploy-backend`が継続的に失敗する。そのため、IAM権限対応まで`backend/serverless.yml`側のリソース定義をコメントアウトして一時的に無効化している（Issue #129）。対象は`opsAlert`関数・`OpsAlertTopic`・`TranscriptApiNoInvocationsAlarm`である。コード自体（`opsAlertLambda.js`等）は残しており、IAM権限対応後はコメントアウトを解除するだけで再度有効化できる

## 秘匿情報

`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`（必須、デプロイ用）はデプロイに使用する。OIDCへ移行中であり、`AWS_DEPLOY_ROLE_ARN`（任意）の登録後はアクセスキーを使わない（手順は[`docs/aws-oidc-setup.md`](docs/aws-oidc-setup.md)、Issue #212）。`YOUTUBE_API_KEY` / `GEMINI_API_KEY`（必須）は動画情報取得・要約生成に使用する。`GOOGLE_OAUTH_CLIENT_ID`（必須）はfrontendのGoogleログインおよび`POST /channels`のアクセストークン検証に使用する。クライアントシークレット・リフレッシュトークンはbackend側では不要である。`LINE_CHANNEL_ACCESS_TOKEN` / `LINE_USER_ID`（任意）は未設定時、LINE通知のみスキップされる。`PI_API_KEY`（必須）は自宅Raspberry PiからのAPI呼び出しを認証する共有シークレットで、Raspberry Pi側にも同じ値を設定する。`OPS_ALERT_LINE_CHANNEL_ACCESS_TOKEN` / `OPS_ALERT_LINE_USER_ID`（任意）は未設定時、運用監視アラートのLINE通知のみスキップされる。ユーザー向け通知用の`LINE_CHANNEL_ACCESS_TOKEN`とは別の、運用監視専用LINE公式アカウントの値を登録する。全プロダクト共通で1つ新規開設したものである（詳細はdev-standards `docs/ops-monitoring-pattern.md`参照）。これらはGitHub Actions Secretsで管理し、コードに埋め込まない。
