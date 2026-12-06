# ロードマップ

「基盤 → 認証と境界 → 記録できる → 振り返れる → 外へつなぐ → 公開前の堅牢化」の順（Phase 5 は 2026-09-11 に Phase 4 より先へ）。経緯は [log.md](log.md)、いまの 3 手は [status.md](status.md)（自動注入）。チェックボックスだけ更新し、経緯は書かない。

## Phase 0 — 基盤（完了 2026-08-23）

歩く骨格（5 月、GH Actions deploy）→ サンドボックス・token 注入・docs アクセス・status hub（8 月）。人手で済ませる準備は 2026-09-02 に完了（経緯は [log.md](log.md)）。

## Phase 1 — 認証と境界

- [x] ツールチェーン更新（wrangler 4 / `@cloudflare/vite-plugin` 1.x / pnpm 11 / vite 8 / TypeScript 7 / `wrangler types`）
- [x] `deploy.yml` の pnpm 衝突を直し、両 workflow の node を 24 へ（#12。ci.yml は安定シェル化 #13）
- [x] Workers Builds へ移行し `deploy.yml` と GitHub secrets を撤去（#33。旧デプロイトークンも削除済み）
- [x] passkey 認証（招待制、`INITIAL_REGISTRATION_TOKEN` → `wrangler secret put`）— skill `cloudflare-workers-passkey-auth`
- [x] スペース・メンバー・招待リンク — skill `cloudflare-workers-space-membership-invite`（最初の migration から、`space_id NOT NULL`）

## Phase 2 — 記録できる（MVP）

- [x] meals / tags / meal_tags / またたべたい（[requirements.md](requirements.md) の設計メモ、[ADR-003](adr/003-meals-tags.md)）
- [x] 写真 — skill `cloudflare-r2-private-image-upload`（クライアント縮小、private R2 `matatabetai-photos`）
- [x] 投稿時サジェスト（直近の料理名、タグで絞り込み、前回内容の引き継ぎ）— [ADR-005](adr/005-meal-suggestions.md)
- [x] e2e 3 spec — `cloudflare-workers-e2e-playwright` / `playwright-e2e-in-docker-sandbox`

## Phase 3 — 振り返れる

- [x] 料理名の集計（期間）、タグ検索（AND）、またたべたい一覧 — [ADR-006](adr/006-lookback-stats-tag-search.md)
- [x] レシピ・リンク欄の 3 項目化（排他をやめる）— [ADR-007](adr/007-recipe-links-ogp.md) §1-2
- [x] URL プレビュー（投稿時スナップショット）— [ADR-007](adr/007-recipe-links-ogp.md) §3-7、okayus-skills の新 skill 候補
- [x] 週 / 月の集計 UI、タグクラウド — [ADR-006](adr/006-lookback-stats-tag-search.md) 改訂 §5-8
- [x] 投稿の編集（[requirements](requirements.md) 11）— [ADR-008](adr/008-meal-edit.md)
- [x] 写真のカルーセル（[requirements](requirements.md) 12）— 2026-09-03 追加
- [x] 写真グリッドのタイムライン（[requirements](requirements.md) 13）— 2026-09-03 追加
- [x] 投稿フォームのダイアログ化（[requirements](requirements.md) 14）— 2026-09-05 追加
- [x] 写真ファーストのトップページ（[requirements](requirements.md) 15: 既定は写真だけ・検索 + 投稿済み写真）— [ADR-009](adr/009-photo-first-home.md)
- [x] 記録ボタンを右下に固定（[ADR-009](adr/009-photo-first-home.md) §5 改訂）+ レシピ・お店の URL を複数に（[requirements](requirements.md) 3 / 5）— [ADR-010](adr/010-multiple-links.md)。2026-09-06 追加
- [x] 写真から開く記録の詳細（[requirements](requirements.md) 16: 送りの操作を写真の上に・そこから編集）— [ADR-011](adr/011-meal-detail.md)。2026-09-06 追加
- [x] 誰が作った料理かを記録（[requirements](requirements.md) 17: スペースの参加者から複数選択）— [ADR-012](adr/012-meal-cooks.md)。2026-09-07 追加
- [x] 記録から同じ料理を別の日に記録する「また記録する」（[requirements](requirements.md) 19）— [ADR-014](adr/014-record-again.md)。2026-09-27 追加
- [x] 写真の壁のセルを 1 秒ごとに切り替える（[requirements](requirements.md) 13 改訂: 複数枚は巡らせ、動きを減らす設定では 1 枚目のまま）— 2026-09-27 追加
- [x] AI と記録するチャット（[requirements](requirements.md) 20: 料理名だけ・写真だけ・レシピだけで AI が推測してすぐ記録、会話で直せる。投稿ボタンの行き先も変わる）— [ADR-015](adr/015-ai-chat-record.md)。2026-12-05 追加、okayus-skills の新 skill 候補（Workers AI の function calling を検証してから書く形と、資格情報の無いローカル・e2e で AI binding を外す方法）
- [x] タグ入力の候補（[requirements](requirements.md) 21: タグ欄の下によく使う順の札が並び、押すと足せる。打っている途中は登録済みのタグに絞る）— [ADR-016](adr/016-tag-candidates.md)。2026-12-06 追加

## Phase 5 — 外へつなぐ

- [ ] kokemusu への日次投稿（[requirements](requirements.md) 18: 自分が作った料理を 1 日 1 苔片で）— [ADR-013](adr/013-kokemusu-daily-push.md)。2026-09-11 追加

## Phase 4 — 公開前の堅牢化

- [ ] bot scan 対策・認証 route のレート制限 — `cloudflare-workers-bot-scan-defense`
- [ ] 凍結列・凍結表の掃除（`recipe_url` / `shop_url` / `meal_link_previews` は rebuild なしで落とせる。CHECK 付きの `recipe_source_type` / `url` は rebuild）
- [x] 写真のバックアップ方針を ADR に（R2 に PITR なし）
- [ ] 日本語部分一致の FTS5 化（LIKE は #58 で稼働。D1 の trigram tokenizer は要確認）、スペース切替 UI
- [x] D1 バックアップ — ホストの週次 timer で export（skill `cloudflare-d1-keyless-host-backup`、2026-09-20）。migration の PR は merge 前に Time Travel の bookmark を PR に残す

---

## 決めること

1. ~~認証 / 認可 / 写真~~ → ✅ passkey / per-space + 招待リンク / private R2 + Worker proxy（[ADR-001](adr/001-project-initiation.md)、2026-08-22）
2. ~~push / PR 経路~~ → ✅ 1 リポ限定 PAT を 1Password で注入（ADR-001 改訂、2026-08-23）
3. ~~リポの可視性~~ → ✅ public（2026-08-23）+ `protect-main` / `no-force-push-anywhere` ruleset + auto-merge opt-in（ADR-001 改訂 2026-08-24）
4. ~~ドメイン~~ → ✅ workers.dev のまま（2026-09-01。`matatabetai.shiraoka.workers.dev` に RP_ID/ORIGIN 固定済みで作業なし。後から custom domain へ移るなら credential 移行戦略ごと再検討 — CLAUDE.md「確定済みの決定」）
5. ~~デプロイ経路~~ → ✅ Workers Builds（キーレス）へ移行済み（ADR-001 §1、#33。GitHub 側に Cloudflare の credential は無い）
6. ~~写真のバックアップ~~ → ✅ 受容（アプリが持つのは縮小コピーで原本はスマホに残る。[ADR-004](adr/004-meal-photos-r2.md) §7、2026-09-01）
7. レシピ本文の取り込み — JSON-LD（schema.org/Recipe）路線で調査を先行（人間: cookpad 等の規約原文をホストのブラウザで確認）→ ADR で決める（2026-09-03。番号は起草時に採る。Readability 全文抽出は採らない）
8. ~~kokemusu 連携の形~~ → ✅ 日次 Cron（00:15 JST）・全スペース・1 日 1 苔片・台帳 `kokemusu_posts`・失敗は翌晩に送り直し（[ADR-013](adr/013-kokemusu-daily-push.md)、2026-09-11）
