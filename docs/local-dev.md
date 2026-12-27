# ローカル開発ガイド

## サンドボックス開発（標準の開発形態, ADR-001）

`pnpm install`・ビルド・テスト・Claude Code は **egress 制限つきコンテナ内**で実行する。ホストで `pnpm install` しない（サプライチェーン対策。構成は okayus-skills `claude-code-docker-sandbox` skill のまま）。

```bash
./up.sh                         # = docker compose up -d（資格情報なし・冪等・何度打っても安全）。初回は build に数分
docker compose logs dev | grep -i 'firewall\|WARN\|NOTE'   # "Firewall verification passed" が 2 行
eval $(op signin)               # 1Password CLI のセッション（desktop app 統合があれば不要。30 分で切れる。↓ の shell.sh 用）
./shell.sh                      # token 付きでコンテナに入る (workspace = リポジトリ root)
docker exec -it matatabetai-dev zsh   # token 無しで入りたいとき
```

- ホスト側は**エディタと git だけ**（bind mount なので編集は即時反映）。コンテナに Cloudflare の credential は入れない（`wrangler login` もしない）
- ホストで wrangler が要る作業（`wrangler login`、`secret put`、`d1 … --remote`、R2 bucket 作成）は `packages/web` で **`./node_modules/.bin/wrangler`** を直接叩く。コンテナが lockfile どおりに入れたものが bind mount でホストからも見える（要 host node 24）。グローバルに入れない。**ホストで `pnpm exec` / `pnpm run` は打たない** — pnpm 11 は実行前に install を自動で走らせ、コンテナが作った `node_modules`（store が `/workspace/.pnpm-store`）と設定が食い違うので消して入れ直そうとする。`pnpm dlx`（`pnpx`）は `node_modules` に触らないが npm からホストに落とすので次善
- credential は **matatabetai 1 リポ限定の GitHub fine-grained PAT** だけ（Contents + Pull requests、Workflows なし、90 日）。**`./shell.sh` が 1Password から解決して、そのシェル（と子プロセス = claude / git / gh）の env にだけ注入する**。git の credential helper は env を echo する inline 関数、`gh` は `GH_TOKEN` を直接読む。**`docker exec` で直に入ったシェルには token が無い**（commit はできるが push できない = fail closed）。コンテナ設定にも PID 1 にも載らないので `./up.sh` は何度打っても安全。skill `sandboxed-agent-github-token-via-1password` 0.2.0
- ⚠️ **2026-08-23 改訂（ADR-001）**: 以前は token を compose の `environment:` に入れて `./up.sh` で注入していた。それだと token が**コンテナ設定の一部**になり、op を通さない `docker compose up -d` が「設定変更」と判定されて[コンテナごと作り直される](https://docs.docker.com/reference/cli/docker/compose/up/)＝ token 消失 + 中の Claude セッションも死ぬ（kokemusu で実測）。注入を exec 時に移して切り離した
- **確認**: `./shell.sh` の中で `test -n "$GH_TOKEN" && echo "len=${#GH_TOKEN}"`（93 文字。値は印字しない）。コンテナ設定に無いことは `docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' matatabetai-dev | grep -c '^GH_TOKEN'` → `0`。⚠️ ホストで `op run -- env` を見ると値は `<concealed by 1Password>`（ちょうど 24 文字）にマスクされるので「24 文字 = 壊れている」ではない
- 初回は `cp packages/web/.dev.vars.example packages/web/.dev.vars` して `SESSION_SECRET`（`openssl rand -hex 32`）と `INITIAL_REGISTRATION_TOKEN`（任意の文字列）を埋め、`pnpm db:migrate` でローカル D1 に migration を当てる。`ORIGIN=http://localhost:5573` はホストのブラウザで開く URL に合わせる（CSRF と WebAuthn の origin 検査がこれと比較する）
- dev サーバーはコンテナ内で `pnpm dev --host 0.0.0.0` → ホストのブラウザから **http://localhost:5573/**（5173 = 汎用 Vite、5273 = kokemusu、5373 = mazuoboeru、5473 = nyalog と衝突しないため）
- `pnpm check` は `wrangler types` のあとに `vp check`（format・lint・型検査）を走らせる。整形の差分で落ちたら `pnpm -C packages/web exec vp check --fix`
- コンテナ内 `claude` の初回認証は OAuth URL をホストブラウザで開いてコードを貼る。auth は named volume `matatabetai_claude-config` に永続化され `docker compose down` でも消えない。project MCP（`cloudflare-docs` / `context7`）は初回に対話セッションで trust 承認が要る（`claude mcp list` が `⏸ Pending approval` → 承認後 `✔ Connected`）
- コンテナ内の claude は `bypassPermissions` が既定（起動 command が container-scope の settings に書く）。その下でも `.claude/settings.json` の deny（force push・`main` への push・`--delete`・`gh auth`・`gh api`・`npx skills update`）と PreToolUse hook は効く。hook は `block-main-commit.py`（main への commit / push）、`require-container.py`（ホストでの pnpm など）、`guard-pr-merge.sh`（`--auto --squash <PR番号>` 以外の merge、ほかのリポの PR の merge、24 時間以内の bookmark コメントが無い migration PR の merge。コンテナの gh 2.23 は clean な PR への `--auto` を弾くので、clean な PR への `--auto` なしの `--squash` は通す）、`guard-push-delete.sh`（リモートのブランチを消す push）。後の 2 本は mazuoboeru と同じもので、命令の位置にある `gh pr merge` / `git push` だけを見る（heredoc の本文や他の命令の引数の中は見ない）。`onFailure: "block"` なので、hook が起動しないときや時間切れのときも止める。判定表のテストは `.claude/hooks/__tests__/` にあり、手で回す。サーバー側の境界は ruleset（ADR-001 改訂 2026-08-24）
- allow は bypass では効かず、ホストのセッションにだけ効く。2026-11-08 に pnpm・node・npx・tsx・wrangler の allow を外し、`docker compose exec` は `dev` サービスに直接続く形だけにした。ホストには wrangler のログインがあり、`Bash(node:*)` は既定のモードで `node …/wrangler.js d1 … --remote` のような本番への操作を確認なしで通しえた（require-container hook は先頭の `wrangler` を止めるが、`node` は止めない）。`docker compose exec:*` は auto mode でも外れず、`-u root` での実行も確認なしで通していた。`git checkout` の allow も外した。`git checkout -- .` は未 commit の変更を確認なしで捨てうるうえ、ブランチの切り替えは `git switch` の allow で足りる
- PR と CI の状態は `gh pr view` / `gh pr checks` で見る。fine-grained PAT は Checks REST API を呼べず、`gh api` は deny している
- 新しい外部ドメインに繋ぐ必要が出たら `.docker/init-firewall.sh` の allowlist に追記 → `docker compose down && docker compose build && ./up.sh`。FATAL list は解決できないと起動が止まるので最小限に。docs サイトは OPTIONAL list へ
- `docker compose` は**プロジェクト直下で `-f` なしで実行**する。`-f` を付けると `docker-compose.override.yml`（okayus-skills のマウント）が黙って外れる
- セッション開始時に `.claude/hooks/session-start.sh` が `docs/status.md` と `docs/log.md` の先頭を注入する（コンテナでも同じ — リポ内のファイルなので再ビルド不要）。auto memory と session はホストとコンテナで別々なので、両方が知るべきことはリポ（status hub / ADR）に書く

## 公式ドキュメントへのアクセス（3 層）

firewall は default-deny なので「docs を見に行く」には経路が要る（skill `cloudflare-mcp-claude-tooling`）。

1. **MCP**: `cloudflare-docs`（Cloudflare 公式、認証不要）と `context7`（`https://mcp.context7.com/mcp`、キー不要。MDN・Hono・Drizzle・React・Vite・Cloudflare Workers を横断）
2. **WebFetch**: OPTIONAL allowlist のホストだけ取得できる — `developer.mozilla.org` `react.dev` `hono.dev` `orm.drizzle.team` `vite.dev` `vitest.dev` `zod.dev` `developer.chrome.com` `web.dev` `developers.cloudflare.com`。`llms.txt` を持つサイト（hono / drizzle / react / vite / vitest / zod / cloudflare）は目次から入る（`llms-full.txt` は巨大なので最後の手段）
3. **WebSearch**: Anthropic 側で実行されるので egress 不要（タイトルと URL だけ返る）

`modern-web-guidance`（Google Chrome、Apache-2.0）は project scope `.claude/skills/modern-web-guidance/` に同梱。HTML / CSS / UI を書く前に `search` で引く（`npx -y modern-web-guidance@latest …` を実行する。registry は FATAL allowlist 済み）。third-party skill は `.claude/skills/` に実体を置き（symlink にしない）、`skills-lock.json` を commit し、足すのも更新するのも単独 PR にする。出自と版は `skills-lock.json`。modern-web-guidance の更新はコンテナ内で `npx skills add GoogleChrome/modern-web-guidance --skill modern-web-guidance -a claude-code --copy -y` を打ち直し、単独 PR にする。`npx skills update` は本体を gitignore 済みの `.agents/` に移して `.claude/skills/` 側を symlink にし、clone 先で壊れるので deny している。

## okayus-skills のマウント（読み取り専用）

`docker-compose.override.yml`（gitignored）が `../okayus-skills/skills` を `~/.claude/skills` に `:ro` でマウントする（2026-09-20 に rw から戻した）。ホストの `~/.claude/skills` にも同じ場所への symlink があるので、書き込み可だと、権限確認なしで動くコンテナが、資格情報を持つホストの Claude が読む指示を書き換えられる。skill の直しはコンテナが内容を PR 本文か報告に書き、編集と commit / PR はホストで `cd ../okayus-skills` して行う。ほかのプロジェクト向けで、このリポで使わない 5 skill は `.claude/settings.json` の `skillOverrides` で `name-only` にし、説明文を skill の一覧に載せない。

## Playwright e2e

chromium は image に焼き込み済み（`PLAYWRIGHT_VERSION` build arg = `1.62.1`。1.59.1 は node:24 だと `install chromium` がダウンロード完了直後に永遠に止まる（node:22 では問題なし、2026-08-22 確認）ので使わない）。web パッケージの `@playwright/test` を同じバージョンに pin し、上げるときは両方を同時に上げて `docker compose build`。

```bash
pnpm e2e          # build → wrangler dev（ビルド成果物、127.0.0.1:5183）→ 4 spec（golden path / 他スペース 404 / URL プレビュー / セキュリティヘッダ）
pnpm e2e:server   # サーバーだけ立てておくと 2 回目以降が速い
```

ローカル D1 の dev データは**全消し**される（global-setup。dev で登録した passkey も消える）。e2e は dev と同じ `packages/web/.wrangler/state` を使うので、消えて困るなら先に退避する。vars は `--var` で渡すので `.dev.vars` は使わない。詳細と詰まりどころは `packages/web/e2e/README.md`（skill `cloudflare-workers-e2e-playwright` / `playwright-e2e-in-docker-sandbox`）。CI では回さない — merge 前にここで流す。

## GitHub token の運用

- **発行**: GitHub → Settings → Developer settings → Fine-grained tokens。Resource owner = 自分、Repository access = `okayus/matatabetai` のみ、Contents: Read and write、Pull requests: Read and write（任意で Actions: Read）、**Workflows は付けない**、期限 90 日
- **保管**: GitHub の画面から直接 1Password へ。`op item create --category "API Credential" --vault "Private" --title "github-pat-matatabetai-sandbox" 'credential=<token>' 'expires=<YYYY-MM-DD>'`。item 名は **1 リポ 1 タイトル**（他プロジェクトの item 名をコピペしない — `op item list --vault Private | grep github-pat-` で確認）
- **ローテーション**: 90 日ごと、または疑いがあれば即時。GitHub で Regenerate → `op item edit … 'credential=<new>' 'expires=<date>'` → **新しい `./shell.sh` を開くだけ**（コンテナは無関係）
- **期限切れの症状**: コンテナ内の `git push` が `remote: Invalid username or token`。`op item get github-pat-matatabetai-sandbox --fields label=expires` を先に見る
- **やらないこと**: `gh auth login`（token をディスクに書く）、`git config credential.helper store`、`echo $GH_TOKEN`、token 入りの remote URL

## トラブルシューティング

- **起動ログで `Failed to resolve <domain>`** → FATAL allowlist のドメインが解決できない。一時的な DNS なら `docker compose restart`、恒久なら allowlist を見直す
- **コンテナ内で `git push` が `401` / `gh` が未ログイン** → `./shell.sh` 以外で開いたシェルにいる。`eval $(op signin)`（desktop app 統合があれば不要）→ `./shell.sh`。コンテナの作り直しは不要
- **`docker inspect` の `Config.Env` に `=` の無い裸の `GH_TOKEN` がある** → 旧方式の残骸。`grep -c '^GH_TOKEN=.'`（`=` の後に 1 文字以上）で確認する。`cut -d= -f1 | grep -c` は裸のキーを「注入済み」と誤答する
- **ホストで `pnpm` を叩いて hook に止められた** → `docker compose exec dev pnpm …` に書き換える（`.claude/hooks/require-container.py`）
- **ホストで `pnpm exec …` が `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`** → pnpm 11 の自動 install がコンテナの `node_modules` を消そうとして、stdin がパイプ（TTY なし）なので確認できず中断した。**中断が正しい** — `y` と答えたり `CI=true` / `confirmModulesPurge=false` を付けたりするとコンテナの `node_modules` が消える。`./node_modules/.bin/<bin>` を直接叩く（2026-08-30、`wrangler secret put` で実測）
- **`claude` の `/model` に Fable 系が出ない** → `DISABLE_TELEMETRY` を compose env に足していないか確認（Statsig を塞ぐと flag-gated model が隠れる）
- **チャット（AI と記録）が送るたびに「いま AI が使えません」** → ローカルでは想定どおり。Workers AI の binding はリモートでしか動かず、コンテナには資格情報が無いので、`pnpm dev`（`remoteBindings: false`）でも e2e（`wrangler dev --local`）でも `AI.run` が投げて 503 になる。「この内容をフォームで書く」でフォームへ写す経路はローカルで試せる。本物の AI の応答は本番で確かめる（ADR-015 §8）
- **Context7 が応答しない** → `mcp.context7.com` は AWS ELB で IP が変わる。firewall は起動時に解決するので `docker compose restart`
