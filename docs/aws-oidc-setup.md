# AWSのOIDC認証への移行手順

GitHub ActionsからAWSへのデプロイを、長期アクセスキーからOIDCの一時クレデンシャルへ切り替える（[Issue #212](https://github.com/uchi-stock/youtube-radar/issues/212)）。
手順は、すべてスマートフォンのブラウザで完結する。背景は、dev-standardsの[`aws-oidc-deploy-pattern.md`](https://github.com/bamiyanapp/dev-standards/blob/main/docs/aws-oidc-deploy-pattern.md)を参照する。

## 使う値

| 項目 | 値 |
| --- | --- |
| OIDCプロバイダーのURL | `https://token.actions.githubusercontent.com` |
| 対象者（audience） | `sts.amazonaws.com` |
| IAMロール名 | `youtube-radar-github-deploy` |
| 信頼する`sub` | `repo:uchi-stock@254372713/youtube-radar@1356461433:ref:refs/heads/main` |
| CloudFormationスタック名 | `youtube-radar-github-oidc`（`ap-northeast-1`） |
| 登録するSecret | `AWS_DEPLOY_ROLE_ARN`（ロールのARN） |

ロールの定義は、[`infra/github-oidc-role.yml`](../infra/github-oidc-role.yml)にある。

このリポジトリの`sub`は、オーナーとリポジトリのIDが付く形式である。
IDの無い`repo:uchi-stock/youtube-radar:...`では一致せず、認証に失敗する。

## 手順

1. workflowの差分（`.github/pending-workflow-patches/212.patch`）を適用し、`main`へ反映する
2. GitHubのActionsタブで「Setup AWS OIDC (manual)」を開く。「Run workflow」でブランチ`main`を選び、実行する
3. 成功したら、[IAMロールの画面](https://console.aws.amazon.com/iam/home#/roles/details/youtube-radar-github-deploy)を開き、ARNをコピーする
4. [Secretsの登録画面](https://github.com/uchi-stock/youtube-radar/settings/secrets/actions/new)で、`AWS_DEPLOY_ROLE_ARN`として登録する
5. Actionsタブで「CD」を開き、ブランチ`main`で実行する。`deploy-backend`と`deploy-frontend`の成功を確認する

同じパッチには、[定期スキャン](periodic-scans.md)のworkflowも入っている。

2の実行は、プロバイダーの用意、ロールの作成、OIDCで認証できることの確認までを行う。何度実行してもよい。
既存のアクセスキーに、IAMとCloudFormationの権限が要る。

## 移行中の動き

- `AWS_DEPLOY_ROLE_ARN`が無い間は、従来のアクセスキーでデプロイする。1を先に反映しても、認証は変わらない
- `AWS_DEPLOY_ROLE_ARN`を登録すると、CDと「Invoke Pipeline (manual)」がOIDCに切り替わる
- 問題があれば、`AWS_DEPLOY_ROLE_ARN`を削除すると、アクセスキーに戻る

## アクセスキーの廃止

OIDCでのデプロイの成功を確かめてから行う。

1. workflowから、アクセスキーの指定と「Setup AWS OIDC (manual)」を削除する
2. AWSのIAMユーザーのアクセスキーを無効化し、問題が無ければ削除する

GitHubの`AWS_ACCESS_KEY_ID`・`AWS_SECRET_ACCESS_KEY`は、Organizationで共有している可能性がある。
他のリポジトリが使っていないことを確かめるまで、削除しない。
