# misskey-narikiri

[Misskey](https://github.com/misskey-dev/misskey) の個人フォーク（`kokoisan/misskey-narikiri`）。本家に追従しつつ、自インスタンスの利用者向けの機能をフラグ付きで追加する。

- フォーク名: **misskey-narikiri**
- 運用: 1人。本家への PR は前提にしない。このリポジトリへの PR は受け付けない
- 本家への問い合わせはしない
- ライセンス: AGPL-3.0-only（新規ファイルにも同じ SPDX ヘッダーを付ける）
- 稼働中のバージョンのソース URL は、そのとき動いているタグに向ける

## ベース

- 土台タグ: `2026.12.0`
- 土台SHA: `94c43586fb2e84f3ff5561a4e0f8e6cda4beac5b`
- 更新日: 2026-12-25

土台は **最新安定版リリースタグのコミット**。`upstream/master` の先端はタグより先行する（未リリースの変更を含み得る）ので土台にしない。
`main` は `upstream/master` のミラー（fast-forward のみ、コミット禁止）。

## 機能一覧

<!-- fork:features:start -->
| ID | 名前 | フラグ | スコープ | 状態 | 連合への露出 | 変更した本家ファイル | migration | 削除・還元条件 |
|---|---|---|---|---|---|---|---|---|
| `avatar-decoration-federation` | アバターデコレーションの連合（API ポーリングで受信） | `avatar_decoration_federation` | backend | experimental | 受信のみ | `packages/backend/src/core/activitypub/models/ApPersonService.ts`<br>`packages/backend/src/core/entities/UserEntityService.ts`<br>`packages/backend/src/postgres.ts` | `1798181966785-ForkRemoteAvatarDecoration.js` | 本家に同等の連合機能が入ったら削除 |
<!-- fork:features:end -->

## フラグ一覧

<!-- fork:flags:start -->
| フラグ | 環境変数 | 既定 | 説明 |
|---|---|---|---|
| `avatar_decoration_federation` | `MISSKEY_FORK_AVATAR_DECORATION_FEDERATION` | OFF | リモートユーザーのアバターデコレーションを API ポーリングで取得する |
<!-- fork:flags:end -->

## 変更した本家ファイル

<!-- fork:upstream-files:start -->
- `packages/backend/migration/1798181966785-ForkRemoteAvatarDecoration.js`（機能: `avatar-decoration-federation`）
- `packages/backend/src/core/activitypub/models/ApPersonService.ts`（機能: `avatar-decoration-federation`）
- `packages/backend/src/core/entities/UserEntityService.ts`（機能: `avatar-decoration-federation`）
- `packages/backend/src/postgres.ts`（機能: `avatar-decoration-federation`）
<!-- fork:upstream-files:end -->

---

## ブランチとコミット

- `upstream` = misskey-dev/misskey、`origin` = kokoisan/misskey-narikiri
- `main` = `upstream/master` のミラー。コミット禁止
- `fork` = 土台 + フォークのコミット群。本家追従時は新しい安定版タグへ rebase する
- `feat/<機能ID>` = `fork` から切る作業ブランチ
- 履歴は線形に保つ（マージコミット禁止）
- rebase 前に現在の先端へタグを打ち、`git push --force-with-lease`、`git range-diff` で意図しない差分がないか確認する

コミットは「基盤 → 機能A → 機能B → リリース」の順。1コミットに付ける trailer は次のいずれか1種類だけ。

| trailer | 用途 |
|---|---|
| `Fork-Feature: <ID>` | 機能の実装・台帳更新。`docs/fork/features.json` に同じ ID の項目が必要 |
| `Fork-Infra: <要約>` | 基盤・管理ファイル・台帳スクリプト・CI の整備 |
| `Fork-Release: <タグ>` | `package.json` の version 変更（version 以外は変えない）とリリース履歴の更新 |

機能開発の手順:

1. `fork/` と許可リストに実装し、`docs/fork/features.json` に項目を追加して `Fork-Feature: <ID>` でコミット
2. `node scripts/fork/ledger.mjs --write` で FORK.md を更新し、同じ `Fork-Feature: <ID>` でコミット
3. `node scripts/fork/check.mjs` が通ることを確認

## パスの区分

| 区分 | パス | ルール |
|---|---|---|
| フォーク領域 | `packages/backend/src/fork/**`、`packages/frontend/src/fork/**`、`packages/frontend-shared/src/fork/**` | 自由に変更可 |
| 機能許可リスト | `packages/backend/src/server/api/EndpointsModule.ts`、`packages/backend/src/postgres.ts`、`packages/backend/src/server/api/endpoints/meta.ts`、`packages/backend/src/core/activitypub/models/ApPersonService.ts`、`packages/backend/src/core/entities/UserEntityService.ts`、`packages/backend/migration/`（新規追加のみ） | `Fork-Feature` で変更可。変更は台帳に自動で載る |
| 台帳 | `FORK.md`、`docs/fork/features.json` | `Fork-Feature` / `Fork-Infra` / `Fork-Release` で変更可 |
| 基盤 | `docs/fork/**`（features.json 以外）、`scripts/fork/**`、`.github/workflows/fork*`、`README.md` | `Fork-Infra` のみ |
| version | `package.json`、`packages/misskey-js/package.json` の `version` | `Fork-Release` のみ。version 以外の変更は不可 |
| 生成物 | `packages/misskey-js/src/autogen/**`、`packages/misskey-js/etc/**` | **どのコミットでも変更禁止**。全 OFF で再生成して本家と同一に保つ（比較ではバージョン表記のみ除外） |
| その他 | 上記以外の本家ファイル | 変更禁止 |

- 許可リストの変更は `scripts/fork/config.mjs` を `Fork-Infra` で編集する
- エンドポイント登録は「fork 側でまとめた配列を本家が1回読む」形にし、機能ごとに `endpoint-list.ts` を触らない
- 独自エンドポイントの型・ドキュメントは `packages/frontend/src/fork/` などに手書きする
- migration のファイル名は `packages/backend/migration/<13桁タイムスタンプ>-<英数>.js`。タイムスタンプは土台の最新より新しくする

## フラグ

- 定義は `packages/backend/src/fork/flags.ts` の1箇所。環境変数 `MISSKEY_FORK_<NAME>` で起動時に読む
- **コード上の既定値は常に OFF**。ON にするのは環境変数のみ
- 未知の `MISSKEY_FORK_*` や解釈できない値は起動エラー（打ち間違い検知）
- 全フラグがキルスイッチ。OFF の独自エンドポイントは未登録とし、API 一覧にも出さない
- フロントへは `meta.fork` で通知。全 OFF ならフィールド自体を出さない
- 分岐は機能の入り口のみ。OFF のとき本家と挙動・レスポンスが同一になること
- フラグには削除条件を決め、不要になったら消す

## 連合・API 互換

- ローカル向け機能は「新規テーブル + 新規エンドポイント + 新規 UI」で完結させる
- ローカル専用データをノートの ActivityPub 表現（本文・添付・投票など）に出さない
- 既存エンドポイントのスキーマ変更、既存 ActivityPub タイプの意味変更は禁止。追加は任意フィールドか新エンドポイントのみ
- nodeinfo の software name は `misskey` のまま。`meta` への追加は任意フィールドのみ
- 機能ごとに連合への露出（なし / 受信のみ / 送信あり）を `features.json` の `federation` に記録する
- ON/OFF がインスタンスごとに混在しても壊れないこと

## DB

- fork の migration は**新規のフォーク用テーブル作成のみ**。既存テーブルへのカラム追加・変更はしない
- 既存テーブルへの外部キーには `ON DELETE CASCADE` か `SET NULL` を付ける（本家コードでのユーザー・ノート削除を失敗させない）
- 適用済み migration の名前・タイムスタンプは変えない。migration は追加のみで、変更・削除は CI が拒否する
- フォーク用テーブルへの後からのカラム追加も nullable か default 付きにし、1つ前のフォークタグが読める形を保つ
- フォーク独自の Redis データは本家コードが読めるか確認する
- 土台バージョンは DB の管理テーブル（または状態ファイル）に記録し、起動時のガードに使う（未実装。最初の機能までに用意する）

## やらないこと

- リポジトリ全体への format / lint --fix、ついでのリファクタ・改名・依存更新
- `locales/*.yml` の広範囲編集（fork 用の名前空間を末尾に足すか、fork 側のファイルに分離する）
- 生成物の手編集
- 本家のテストを書き換えて通すこと（書き換えたくなったら互換性を壊している）

## 本家追従手順

```sh
git fetch upstream --tags
git switch main && git merge --ff-only upstream/master
# 新しい安定版タグを土台にする
git switch fork
git tag "pre-rebase-$(date +%Y%m%d)"   # 万一のため先端にタグを打つ
git rebase --onto <新しい土台タグ> <古い土台SHA> fork
git range-diff <古い土台SHA>..pre-rebase-... <新しい土台タグ>..fork  # 意図しない差分がないか確認
# FORK.md の土台タグ・土台SHA・更新日を書き換え、ledger --write して Fork-Infra でコミット
node scripts/fork/ledger.mjs --write
node scripts/fork/check.mjs
git push --force-with-lease origin fork
```

- 本家のセキュリティ修正は最優先で取り込む（公開から目標3〜7日以内）
- 2026.12.1 以降は Node.js の最低版が上がる（24.24.0 / 26.15.1）ので、デプロイ環境を先に確認する

## 更新手順

1. 書き込みを止める（メンテナンスモード。DB への書き込みが止まった状態にする）
2. その状態で DB バックアップと Redis スナップショットを取得し、時刻を記録する
3. デプロイ、migration、起動確認
4. 書き込みを再開

先にバックアップを取ると、停止までの投稿が復元時に消える。順番を守ること。
検証環境で更新と復元を一度リハーサルしてから本番に適用する。

## 切り戻し（4段階、上から順に）

1. **フラグ OFF**（同じタグのまま該当フラグだけ外す）。データ損失なし
2. **同じ土台の直前フォークタグ**（`fork.2` → `fork.1` など）。データ損失なし
3. **土台SHA（無改造の本家）**。`fork.1` しかない場合や機能を全部切りたい場合。フォーク用テーブルは残るが本家コードは無視するので、データ損失なし
4. **バックアップ復元**。最後の手段。更新後の投稿・フォローは消え、連合先には残る。使うのは土台の版をまたぐ切り戻しや DB 破損のときだけ

- 土台をまたぐ切り戻しは原則せず、可能なら同じ土台のまま前進修正する
- 各段階のフラグ設定は、リリース履歴に記録したそのリリースの設定を使う（未知のフラグで起動エラーになるため）
- **NixOS の generation 切り替えで戻してよいのは同じ土台の中だけ**。土台が違う generation を選ぶと旧コードが新しい DB で動く
- 配備側で「DB に記録した土台バージョン」と「起動するビルドの土台」が一致しなければ起動しないガードを入れる（段階3でフォーク用テーブルを消さないこと）

## リリース履歴

| タグ | 土台 | 有効フラグ | 備考 |
|---|---|---|---|
| （未リリース） | 2026.12.0 | なし | 基盤のみ |

## 公開・AGPL

- インスタンスのソース URL を稼働中のタグに向ける。flake 側で当てるパッチも公開対象
- インスタンス固有の設定・デプロイファイル（flake、compose など）は `fork` ブランチに載せない（別ブランチか別リポジトリ）
- 「`fork` は履歴が書き換わる・参照はタグ」「PR は受け付けない」「本家へ問い合わせない」はこの文書と README に明記する

## 検証

```sh
node scripts/fork/check.mjs        # 台帳・コミットルール・フラグ・migration の検証
node scripts/fork/ledger.mjs --write  # FORK.md の自動生成ブロックを更新
```

## テスト環境（グローバルを汚さない）

Node・pnpm・PostgreSQL・Redis は `scripts/fork/dev-env` の flake から使い、データ・ログ・pnpm ストアは `.fork-test/` に閉じ込める。システムのサービスや既定ポート（5432 / 6379）、`.gitignore` には触れない（`.fork-test/` は `.git/info/exclude` にだけ追記される）。

```sh
scripts/fork/test-env.sh up        # PostgreSQL (54312) と Redis (56312) を .fork-test/ で起動
scripts/fork/test-env.sh status
scripts/fork/test-env.sh down      # 停止（データは残る）
scripts/fork/test-env.sh reset-db  # test-misskey を作り直す
scripts/fork/test-env.sh destroy   # 停止して .fork-test/ を削除
scripts/fork/test-env.sh run pnpm --filter backend test   # 起動して実行（lockfile は凍結、pnpm は 12.9.0 固定）
```

注意: フラグ判定は `MISSKEY_FORK_*` を厳格に扱うため、開発用の環境変数に `MISSKEY_FORK_` 接頭辞を使わない（開発シェルは `NARIKIRI_DEV_ENV`）。

## 連合の再現（2インスタンス）

本家の `packages/backend/test-federation`（`a.test` / `b.test` の2インスタンス、自前 CA、nginx）を rootless podman + nix shell の docker-compose で動かせる。

1. `scripts/fork/test-env.sh run pnpm --filter backend... build` でバックエンドをビルド
2. `cd packages/backend/test-federation && nix shell nixpkgs#openssl -c bash ./setup.sh && chmod 644 certificates/*.test.key`
3. `podman system service --time=0 unix:///tmp/podman.sock &`
4. `DOCKER_HOST=unix:///tmp/podman.sock NODE_VERSION=26.13.1 nix shell nixpkgs#docker-compose -c docker-compose up -d --scale tester=0`
5. フラグを有効にする場合は `.config/docker.env` に `MISSKEY_FORK_AVATAR_DECORATION_FEDERATION=true` を足して misskey を再作成する。nginx は起動時に上流の IP を解決するので、misskey を作り直したら `a.test` / `b.test` も作り直す
6. テストは tester コンテナで実行する（例: `docker-compose run --rm --no-deps --entrypoint node tester <script>`）。`NODE_EXTRA_CA_CERTS` は tester に設定済み

`.config/*.test.*`・`certificates/`・`volumes/`・`docker.env` は test-federation の `.gitignore` で無視される。コンテナイメージは rootless podman のユーザー領域に残る。

AI に作業させる場合は `docs/fork/ai-rules.md` を先に読ませる。
