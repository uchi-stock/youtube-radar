@dev-standards/CLAUDE.md

# プロジェクト固有ルール（youtube-radar）

## 概要

お気に入りYouTubeチャンネルをAIが定期巡回し、新着動画の概要欄をLLMで要約・重要度判定してLINEへ通知するアプリ。詳細な仕様・将来構想は[`docs/product-spec.md`](docs/product-spec.md)を参照する。

## 構成

- 対象パッケージ: `backend`（Node.js。定期巡回パイプライン本体）。また、Googleログイン→登録チャンネル一覧表示用の`frontend/`を持つ（React 19 + Vite + TypeScript + Bootstrap 5.3）。バックエンドを介さない表示専用である（将来的な「誰でもアカウント設定して使える」構想の入り口、Issue #44・#45）。`pi/`は廃止した字幕取得スクリプトで、CIの設定から外すまで残している（Issue #164）。
- 実行基盤: AWS Lambda（EventBridge Schedule）。新着検知（`src/lambda.js`、6時間ごと）と要約・通知（`src/summaryLambda.js`、10分ごと）を担う。字幕はブロックされて取得できないため使わず、タイトルと概要欄だけを要約する（Issue #164）。`src/transcriptApi.js`/`src/transcriptApiLambda.js`はAPI Gateway HTTP APIである。frontend向けの参照と、例外報告の受け付けのみを提供する。IaCはOSLS（`backend/serverless.yml`、`osls`パッケージ）で管理する。dev-standards標準の`docs/nextjs-static-lambda-pattern.md`に準拠する。`.github/workflows/cd.yml`から`dev-standards`の`.github/actions/deploy-serverless`複合actionでデプロイする
- 動画単位の処理状態（`PENDING`/`COMPLETED`/`FAILED`）を持つ。DynamoDBで管理する（`backend/src/lib/dynamoStore.js`）。`TRANSCRIPT_NOT_FOUND`は字幕を使っていた頃の旧レコードにだけ残る
- CI: `.github/workflows/ci.yml`から`dev-standards/reusable-ci.yml`を呼び出す。`packages`入力（`backend`/`pi`/`frontend`の3要素）を使う。reusable-ci.ymlの固定2パッケージモード（`frontend_dir`/`backend_dir`入力）はfrontend/backendの2つしか扱えない。対応するジョブ名は`frontend-test`/`backend-test`である。`pi`を追加できない。そのため、`packages`入力によるmatrix構成（`package-test (backend)`等のジョブ名になる）を使っている。この結果、CI画面では`frontend-test`/`backend-test`固定ジョブが常にskipped表示になる。これは仕様通りの挙動であり不具合ではない。実体のテストは`package-test (backend)`で実行される。`package-test (pi)`でも実行される。または`package-test (frontend, ...)`で実行される
- チャンネル登録: 設定ファイルでの手動管理は行わない。frontendへのGoogleログインをトリガーに、そのアカウントのYouTubeチャンネル登録（サブスクライブ）一覧を取得する。取得した一覧は`POST /channels`（`backend/src/channelsApiLambda.js`）でDynamoDBへ永続化する。テーブルは`backend/src/lib/channelsStore.js`で管理する。ユーザーのメールアドレスをパーティションキーとし、各ユーザーは自分の行にのみ書き込む。`discover`Lambda（`backend/src/lambda.js`）はこのDynamoDBのチャンネル一覧を読んで新着検知する。そのため、backend側は継続的なOAuthリフレッシュトークンを保持しない（Issue #93）
- 処理済み動画管理: DynamoDB（`backend/src/lib/dynamoStore.js`。テーブル定義は`backend/serverless.yml`）
- 運用監視（無効化中）: `opsAlert` Lambda（`backend/src/opsAlertLambda.js`）は通知の中継役である。SNS Topic（`OpsAlertTopic`）の内容を、運用監視専用LINE Botへ送る。実装はdev-standards `shared/lambda/opsAlertNotifier.js`を参照する。詳細は`docs/ops-monitoring-pattern.md`を参照する。デプロイ用IAMユーザーにSNS関連の権限が無いため、`backend/serverless.yml`側の定義をコメントアウトしている（Issue #129）。Raspberry Piの呼び出し途絶を検知するアラーム（Issue #122）は、Piの廃止に合わせて削除した（Issue #164）

## 秘匿情報

`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`（必須、デプロイ用）はデプロイに使用する。OIDCへ移行中であり、`AWS_DEPLOY_ROLE_ARN`（任意）の登録後はアクセスキーを使わない（手順は[`docs/aws-oidc-setup.md`](docs/aws-oidc-setup.md)、Issue #212）。`YOUTUBE_API_KEY` / `GEMINI_API_KEY`（必須）は動画情報取得・要約生成に使用する。`GOOGLE_OAUTH_CLIENT_ID`（必須）はfrontendのGoogleログインおよび`POST /channels`のアクセストークン検証に使用する。クライアントシークレット・リフレッシュトークンはbackend側では不要である。`LINE_CHANNEL_ACCESS_TOKEN` / `LINE_USER_ID`（任意）は未設定時、LINE通知のみスキップされる。`OPS_ALERT_LINE_CHANNEL_ACCESS_TOKEN` / `OPS_ALERT_LINE_USER_ID`（任意）は未設定時、運用監視アラートのLINE通知のみスキップされる。ユーザー向け通知用の`LINE_CHANNEL_ACCESS_TOKEN`とは別の、運用監視専用LINE公式アカウントの値を登録する。全プロダクト共通で1つ新規開設したものである（詳細はdev-standards `docs/ops-monitoring-pattern.md`参照）。これらはGitHub Actions Secretsで管理し、コードに埋め込まない。
