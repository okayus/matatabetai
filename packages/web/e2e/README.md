# e2e（Playwright）

配線と「存在の事実」だけを見る 5 spec。ドメインの意味は `worker/**/*.test.ts`（vitest）。

- `golden-path` — 初回登録 → リロードで残る → 記録（写真・タグの候補・サジェスト・編集・また記録する・削除）、投稿ボタンが開くチャットから AI の無いローカルでは「使えない」知らせ → フォームへ写して記録 → ホームの検索（♥ / タグ AND / 料理名、URL に残る）→ ふりかえりの集計と札・行からホームへ → 招待リンク → 別ブラウザが招待から参加 → メンバーに並ぶ → ログアウト → ログイン
- `authorization-boundary` — 他スペースは API 404（本文固定。チャットの送信も）+ UI のアクセス拒否
- `link-preview` — 投稿 → 応答後の OGP 取得 → カード（画像は private R2 経由）/ 取れない URL はプレーンリンクのまま
- `security-headers` — CSP / X-Frame-Options / nosniff / Referrer-Policy が `/`・`/api`・`/health` に付く、未知の `/api/*` が JSON、CSRF Origin 検査
- `fatal` — 描画中の例外で白紙にならない。`/api` を `page.route` で差し替えて（セッションあり + `photos` を欠いた記録）描画を落とす → 「表示できませんでした」と「再読み込み」が出て、アプリは外れている（`main.tsx` の `onUncaughtError` → `FatalScreen`）→ 差し替えを外して「再読み込み」を押すとアプリが戻る。アカウントも D1 の行も作らない

## 動かし方（コンテナ内）

```bash
pnpm e2e            # build → wrangler dev（127.0.0.1:5183、ビルド成果物）→ 5 spec
pnpm e2e:server     # サーバーだけ立てておく（2 回目以降の pnpm e2e が速い。reuseExistingServer）
```

- **ローカル D1 の dev データは全消しされる**（global-setup が `DELETE` してから他家族を seed する）
- `.dev.vars` は使わない。`e2e:server` が `--var` で `ORIGIN` / `RP_ID=localhost` / `SESSION_SECRET` / `INITIAL_REGISTRATION_TOKEN` を渡す（`playwright.config.ts` と同じ値）
- `link-preview` の「外部サイト」は `e2e/fixtures/site/` を `dist/client/e2e-fixture/` に写したもの（`e2e:server` がコピーする）。本番のビルド成果物には入らない
- `e2e:server` は `wrangler dev --local` で立てる。AI binding はリモートでしか動かず、資格情報の無いコンテナでは remote proxy が立たないので、全部の binding をローカルにする。チャットの送信は `AI.run` が投げて 503 `ai_unavailable` になり、それを「AI が使えない」経路として見る（本物の AI の応答は本番で持ち主が確かめる — ADR-015 §8）
- `pnpm dev`（5173）とは別ポートなので同居できる
- CI では回さない（`playwright.config.ts` の冒頭）。merge 前にここで流す

## 詰まったら

| 症状 | 原因 |
|---|---|
| `D1_ERROR: no such table` | `--persist-to .wrangler/state` が外れて dist 相対の空 DB を見ている |
| `Executing inline script violates CSP` | `vite dev` に向いている。ビルド成果物を配信すること |
| verify が `challenge_mismatch`、begin は 200 | `ORIGIN` と `baseURL` の不一致（scheme / host / port） |
| 接続はできるが応答が来ない | `--ip 127.0.0.1` が外れている（localhost bind はコンテナで止まる） |
| 1 本目は通るのに、以降が全部 `ECONNREFUSED`（直前に `500 Network connection lost` と `✘ [ERROR]`） | 読まずに返す口（session の 401・CSRF の 403・所属外の 404）に body 付きで送った。wrangler dev の proxy が次のリクエストで落ちて終わる。そういう口には body を付けない（Worker は直さない — skill `cloudflare-workers-e2e-playwright` Trap 3） |
| `browser not found` | image の chromium と `@playwright/test` の版ずれ。docker-compose.yml の `PLAYWRIGHT_VERSION` と揃えて rebuild |
