# 定期スキャン

PRが出なくても、依存関係・秘密情報・Lambdaランタイムの期限切れを検知する（[Issue #212](https://github.com/uchi-stock/youtube-radar/issues/212)）。
中身はdev-standardsの再利用ワークフローである。判定の内容は、dev-standardsの[定期リスクチェック](https://github.com/bamiyanapp/dev-standards/tree/main/docs/ci-cd/cicd-security/dependency-risk-judgment-periodic-scans)を参照する。

## 動くスキャン

| スキャン | 時刻（日本時間） | 見つけるもの |
| --- | --- | --- |
| 依存の脆弱性 | 毎日 6時台 | 依存パッケージの既知の脆弱性 |
| 依存のサポート終了 | 毎週月曜 6時台 | 非推奨になった直接依存 |
| 秘密情報 | 毎週月曜 6時台 | 過去の履歴に残るキーやパスワード |
| Lambdaランタイム | 毎週月曜 6時台 | サポート終了まで90日以内のランタイム |

依存のスキャンは、ルート・`backend`・`frontend`・`pi`の`package-lock.json`を対象にする。
ランタイムのバージョン遅延スキャンは使わない。理由は、`.github/periodic-scans-opt-out.json`に書いた。

## 使い始める

workflowは、`.github/pending-workflow-patches/212.patch`に入っている。パッチを適用して、既定ブランチへマージすると動き出す。
`main`への反映や、AWSの準備は要らない。

すぐに確かめるときは、GitHubのActionsタブで「Periodic Scans」を開き、「Run workflow」を実行する。4つのスキャンがすべて動く。

## 結果の見方

何か見つかると、`[自動]`で始まるタイトルのイシューが作られる。解消すると、次のスキャンで自動的に閉じる。
何も無ければ、イシューは作られない。

依存の脆弱性スキャンは、対応にかかった時間の記録を`docs/generated/`へ自動でコミットする。
