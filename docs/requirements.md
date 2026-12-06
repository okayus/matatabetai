# 要件（正典）

2026-08-22 時点の要件（3〜5・8 の改訂と 10 の追加は 2026-09-03 — [ADR-007](adr/007-recipe-links-ogp.md)、11〜13 の追加は 2026-09-03、11 の詳細は [ADR-008](adr/008-meal-edit.md)、14〜15 の追加は 2026-09-05、15 の詳細は [ADR-009](adr/009-photo-first-home.md)、14 の投稿ボタンの位置と 3 / 5 / 8 / 10 の URL 複数化は 2026-09-06 改訂 — [ADR-010](adr/010-multiple-links.md)、16 の追加は 2026-09-06 — [ADR-011](adr/011-meal-detail.md)、17 の追加は 2026-09-07 — [ADR-012](adr/012-meal-cooks.md)、18 の追加は 2026-09-11 — [ADR-013](adr/013-kokemusu-daily-push.md)、19 の追加は 2026-09-27 — [ADR-014](adr/014-record-again.md)、13 のセルの自動切り替えは 2026-09-27 改訂、20 の追加と 14 の投稿ボタンの行き先は 2026-12-05 — [ADR-015](adr/015-ai-chat-record.md)）。2026-05 の製品意図（CLAUDE.md「このアプリは何のためにあるか」）を前提に、機能要件を列挙する。変更はこのファイルを更新してから実装する。

## 一言で

家族が、その日食べたものを写真・URL・タグ付きで記録し、振り返って楽しみ、「またたべたい」ものを次の献立につなげるアプリ。

## 機能要件

1. **スペースと招待** — スペースにアカウントを招待できる。家族で同じスペースに食べたものを記録する（各ユーザーはスペースを 1 つ作成でき、招待リンクで他のスペースにも参加できる）
2. **画像アップロード** — 投稿に写真を付けられる（複数可）。写真は家族以外に見えない
3. **レシピ URL** — 投稿にレシピの URL を載せられる（**複数可**。1 品に複数のレシピを参考にすることがある — [ADR-010](adr/010-multiple-links.md)）
4. **作り方メモ** — 自分のレシピやアレンジを本文で書ける（旧「自作レシピ」。3〜5 は排他ではなく独立の任意 3 項目で、併用できる）
5. **お店・商品 URL** — 外食した店や買ったものの URL を、レシピ URL とは別枠で載せられる（**複数可**。URL はレシピと合わせて 1 投稿 6 本まで — [ADR-010](adr/010-multiple-links.md) §2）
6. **食材タグとタグ検索** — 使った食材をタグとして登録し、タグで検索できる（複数タグは AND）
7. **集計** — 食べたものを集計できる。当面は**料理名**で集計する（同じ料理でも冷蔵庫の中身で食材が変わるため、食材は集計単位にしない）
8. **サジェスト** — 投稿時に最近食べたものがサジェストされ、タグで絞り込める。選ぶと前回の内容（リンク 2 種は本数ぶん全部・作り方メモ / タグ）を引き継いで編集できる
9. **またたべたい** — 投稿に「またたべたい」をトグルできる（2026-05 の設計より）。一覧・集計で前に出し、次の献立の起点にする
10. **URL プレビュー** — レシピ／お店・商品の URL は、投稿時に取得して保存したタイトル・画像のカードで表示される（スナップショット: リンク切れでもカードは残る）。カードは URL 1 本につき 1 枚

11. **投稿の編集** — 記録した内容をあとから直せる（打ち間違い・あとから足す写真・貼り替える URL）。スペースのメンバーなら誰の記録でも直せ、「記録したのは誰か」と記録した日時は動かない（[ADR-008](adr/008-meal-edit.md)）
12. **写真のカルーセル** — 複数枚付いた投稿は、写真をカルーセルで切り替えて見られる
13. **写真グリッド** — タイムラインを、写真だけを並べたグリッドでも見られる。複数枚付いた投稿のセルは 1 秒ごとに写真が切り替わる（最後の次は 1 枚目へ戻る。動きを減らす設定の端末では 1 枚目のまま）。タップすると、いま見えている 1 枚から詳細（要件 16）がひらく

14. **投稿フォームのダイアログ化** — 記録の投稿は、トップページの投稿ボタンから開くダイアログで行う（フォームが常にページ上部を占めない）。投稿ボタンが開くのは AI と記録するチャット（要件 20）で、フォームはチャットの「フォームで書く」から開く。投稿ボタンは画面の右下に固定したアイコンで、どこまでスクロールしても押せる（[ADR-009](adr/009-photo-first-home.md) §5 改訂、行き先は [ADR-015](adr/015-ai-chat-record.md) §1）
15. **写真ファーストのトップページ** — トップページは検索と投稿済み写真を主役にする。タイムラインの既定は「写真だけ」（「くわしく」へは切り替え）。検索は料理名の部分一致 + またたべたい + タグ AND で、ふりかえりは集計だけに（[ADR-009](adr/009-photo-first-home.md)）
16. **記録の詳細** — 写真をタップすると記録の詳細がひらく。写真をカルーセルで送りながら、料理名・日付・タグ・リンク・メモを読み、そこから「またたべたい」「また記録する」（要件 19）「編集」「削除」ができる。送る操作（← →・何枚目かの札・行き先の点）は写真の上に常に出ている（[ADR-011](adr/011-meal-detail.md)）

17. **作った人** — 記録に「誰が作ったか」を残せる。スペースに参加している人から選び、複数人えらべる（二人で作った回もある）。記録した人とは別物で、選ばなければ「作った人は記録していない」（外食など）。作った人がスペースを抜けても記録には残る（[ADR-012](adr/012-meal-cooks.md)）

18. **kokemusu への日次投稿** — 持ち主が作った料理（作った人に自分が入っている記録。スペースは問わない）を、持ち主の日記 kokemusu に日ごと 1 本の苔片として自動で積む。本文は料理名とレシピのリンクだけ、タグは `料理`。送るのは閉じた日（前日以前）の分で、送った後の訂正・削除は反映しない。画面には出さない（[ADR-013](adr/013-kokemusu-daily-push.md)）

19. **記録からまた記録する** — 記録の詳細と「くわしく」の行の「また記録する」から、同じ料理を別の日の記録として新しく記録できる。引き継ぐのは要件 8 と同じ料理の属性（料理名・リンク 2 種・作り方メモ・タグ）で、日付は今日。写真・ひとことメモ・作った人・またたべたいは引き継がず、元の記録は動かない（[ADR-014](adr/014-record-again.md)）

20. **AI と記録する** — 投稿ボタンから AI とのチャットを開き、料理名だけ・写真だけ・レシピ（URL か本文）だけを送ると、AI が料理名と食材タグ（一般的な材料と、家族の過去の記録の表記・付け方から）を推測して、確かめずにすぐ記録する。違っていたら会話で直せる（「豚肉だったよ」でタグを直す）。「またたべたい」と言えばまたたべたい（要件 9）も付く。AI が直せるのはそのチャットで記録した分だけで、記録を消すことはできない。記録した内容はチャットにカードで出て、そこから記録の詳細（要件 16）を開いて手で直せる。AI が使えないとき（1 日の無料枠の使い切り・障害・送りすぎ）は、送った内容を下書きにしてフォームで続けられる（[ADR-015](adr/015-ai-chat-record.md)）

21. **タグ入力の候補** — 記録フォームと編集フォームのタグ欄の下に、スペースで使われているタグが候補として並ぶ。何も打っていなければよく使う順（付いている記録の多い順）に出て、押すと欄に入り、もう一度押すと外れる。打っている途中は、その語を含むタグだけに絞られ、押すと打ちかけの語がそのタグに置き換わる。候補に無いタグは、これまでどおり打って足せる（[ADR-016](adr/016-tag-candidates.md)）

## 非機能・前提

- 利用者は家族数人、スマホ中心。認証は passkey（招待制・パスワードなし）
- 写真は private（URL を知っていても cookie なしでは見えない）。アップロード前にクライアントで縮小し EXIF/GPS を落とす
- Cloudflare の無料枠に収まる規模（R2 10 GB-month / Workers Free / Workers AI 1 日 10,000 Neurons — アカウントのほかのアプリと共有）
- AI（要件 20）に渡すのは、チャットで送った文・写真・URL のページの見出しと、スペースの料理名・タグ・メンバーの表示名だけ。写真が AI に渡るのはチャットで送ったときだけ。Workers AI は入力と出力を保存せず学習にも使わない（zero data retention）。チャットのやりとりはサーバーにもログにも残さない
- 将来の一般公開に備え、bot scan 対策・レート制限・認可境界はインフラ側で最初から持つ
- 家族規模の運用で十分な範囲に留める: リアルタイム同期・通知・栄養計算は要件外

## ドメインモデル（草案 — 実装時に ADR で確定する。認証・スペースの 6 表は [ADR-002](adr/002-auth-spaces-invites.md)、meals / tags / meal_tags は [ADR-003](adr/003-meals-tags.md)、meal_photos は [ADR-004](adr/004-meal-photos-r2.md) で確定済み。サジェストは表を増やさず読みだけで組む — [ADR-005](adr/005-meal-suggestions.md)。リンク 3 項目化と meal_link_previews は [ADR-007](adr/007-recipe-links-ogp.md)。投稿の編集も表を増やさない — [ADR-008](adr/008-meal-edit.md)）

```
spaces / space_members / invites          ← skill cloudflare-workers-space-membership-invite
users / credentials / sessions            ← skill cloudflare-workers-passkey-auth

meals        (id, space_id, name, name_normalized, eaten_on, meal_type?,
              recipe_text (作り方メモ), note,
              mata_tabetai (bool), created_by, created_at, updated_at)
              ※ 凍結列 = recipe_source_type / url（ADR-007 §2）と recipe_url / shop_url
                （ADR-010 §3）。Phase 4 の rebuild でまとめて掃除
meal_photos  (id, meal_id, r2_key, thumb_key, content_type, size_bytes, width, height,
              created_by, created_at)                                   ← skill cloudflare-r2-private-image-upload
meal_links   (id, meal_id, kind ('recipe'|'shop'), position, url,
              status ('pending'|'ok'|'failed'), title, description, site_name,
              image_r2_key, fetched_at, created_at)                     ← ADR-010
              ※ 旧 meal_link_previews は凍結表（ADR-010 §3）
tags         (id, space_id, name, name_normalized)   UNIQUE(space_id, name_normalized)
meal_tags    (meal_id, tag_id)                       PK(meal_id, tag_id)
meal_cooks   (meal_id, user_id)                      PK(meal_id, user_id)   ← ADR-012
             ※ 作った人。行はスペースのメンバーだけが立つ（INSERT … SELECT）が、
               抜けた後も残る（過去の事実）。記録した人 = meals.created_by とは別
kokemusu_posts (meal_id PK, status ('ok'|'retry'|'failed'), http_status,
                attempted_at, posted_at)                                ← ADR-013
             ※ kokemusu へ送った台帳。meals の CASCADE 子。表示には使わない
```

- `name_normalized` = NFKC 正規化 + trim + 小文字化。集計・サジェスト・タグ一意性はこちらを使う。表示は入力そのまま
- レシピ URL（複数）/ お店・商品 URL（複数）/ `recipe_text`（作り方メモ）は独立の任意 3 項目（併用可）。URL は `meal_links` が持ち、`meals` の列ではない（[ADR-010](adr/010-multiple-links.md) §1）。旧 `RecipeSource` DU（排他）は [ADR-007](adr/007-recipe-links-ogp.md) で廃止し、`recipe_source_type` と `url` は CHECK を満たすためだけの凍結列
- `meal_type`（朝/昼/夜/間食）は任意。集計要件には不要なので nullable
- `eaten_on` は日付（JST の日付文字列）。時刻は持たない

## 主要クエリ

- 集計: `SELECT name, COUNT(*) FROM meals WHERE space_id = ? AND eaten_on BETWEEN ? AND ? GROUP BY name_normalized ORDER BY COUNT(*) DESC`
- タグ検索（AND）: `meal_tags` を tag ごとに JOIN、または `GROUP BY meal_id HAVING COUNT(DISTINCT tag_id) = N`
- サジェスト: 料理名ごとの直近 1 件（`row_number() over (partition by name_normalized order by eaten_on desc, created_at desc)` = 1）を `eaten_on DESC` で 20 件。`GROUP BY` + `MAX` の bare column は同着で行が定まらない — [ADR-005](adr/005-meal-suggestions.md) §2
- またたべたい: `WHERE mata_tabetai = 1 ORDER BY eaten_on DESC`
- 部分一致: `name_normalized LIKE '%' || ? || '%'`（FTS5 は要件が出てから）

## 決めていないこと（backlog）

- レシピ本文の取り込み — JSON-LD（`schema.org/Recipe`）の材料・手順を「作り方メモ」の下書きに整形する案が本命（Readability 全文抽出は権利・規約リスクで採らない）。規約調査（人間がホストで cookpad 等の原文を確認）→ ADR で決める（番号は起草時に採る。008 の予約は外した）
- スペース切替 UI（内部モデルは複数スペース対応、UI は当面 1 スペース）

## 実装への設計メモ（CLAUDE.md から移設、2026-08-23）

- **集計は料理名**（`meals.name`）で `GROUP BY`。同じ料理でも冷蔵庫の中身で食材が変わるため、食材ではなく名前が集計単位。保存時に NFKC 正規化 + trim した `name_normalized` を持ち、表記ゆれを減らす
- **食材はタグ**（`tags` / `meal_tags` の多対多、スペース単位で一意）。タグ検索は `?tags=a&tags=b` の AND
- **サジェスト**: 投稿画面に料理名ごとの直近 1 件を出し、タグ（AND）で絞り込める。選ぶと前回のリンク 2 種・作り方メモ / タグを複製して編集できる（メモ・日付・タイミングは引き継がない — [ADR-005](adr/005-meal-suggestions.md) §5）。記録の詳細・くわしくの行の「また記録する」も同じ引き継ぎで、入口が違うだけ（`carryOverFrom` → `applyCarryOver` — [ADR-014](adr/014-record-again.md)）
- **リンクとメモ**はレシピ URL / お店・商品 URL / 作り方メモの独立 3 項目（併用可、排他をやめた）。URL は種類ごとに複数貼れ、合計 6 本まで（[ADR-010](adr/010-multiple-links.md) §2 — Workers Free の外部 subrequest 50/invocation が天井）。URL プレビューは投稿時スナップショットで、URL と同じ `meal_links` の行 + R2 — [ADR-007](adr/007-recipe-links-ogp.md) / [ADR-010](adr/010-multiple-links.md)
- **編集**は内容の全置き換え（`PUT /meals/:id`）。またたべたい・写真は別リソースのまま、タグは張り替え、URL は同じものを据え置いて足し引きだけ行う（貼り替えた分だけプレビューを取り直す）— [ADR-008](adr/008-meal-edit.md) / [ADR-010](adr/010-multiple-links.md) §4
- **作った人**は `meal_cooks` の結合行（複数可、スペースのメンバーから選ぶ）。記録した人（`created_by`）とは別で、表示は「◯◯・△△ が作った、□□ が記録」の 1 行に畳む。編集は張り替えではなく足し引き（抜けた人の行を黙って消さない）、サジェストでは引き継がない（回ごとに変わる）— [ADR-012](adr/012-meal-cooks.md)
- **kokemusu への日次投稿**は Cron（00:15 JST）で、`vars.KOKEMUSU_COOK_USER_ID` が作った人に入っている記録を、閉じた日ごとに 1 苔片にまとめて送る。本文は料理名とレシピのリンク、タグは `料理`、`kind` は `output`。送った記録は `kokemusu_posts` に残し（失敗は翌晩に送り直す。400 / 401 / 403 は人手）、受け側の契約は転記せず `docs/senders.md` と vendoring した schema を読む — [ADR-013](adr/013-kokemusu-daily-push.md)
- **AI と記録する**は `POST /api/spaces/:spaceId/chat` 1 本で、1 通ごとに AI（Workers AI の `@cf/google/gemma-4-26b-a4b-it`）を 1 回呼び、AI が選んだ「記録する」「直す」をサーバーが検証してから既存の作成・編集と同じ経路で書く。会話はクライアントだけが持ち、表は増やさない。返事の文は AI の言葉ではなく、実際に書けた内容からサーバーが組み立てる — [ADR-015](adr/015-ai-chat-record.md)
- **タグ入力の候補**は、タグ欄（1 行の文字列のまま）の下に語彙（`GET /tags?all=1`、よく使う順）を札で出す。末尾に区切りの無い最後の語が「入力途中」で、無ければ上位 12 件、あればその語を含むタグだけ（かなとカナ・全角と半角・大文字と小文字は同一視、漢字とかなは寄せない）。札は欄の文字列を書き換えるだけで、送る形は変わらない — [ADR-016](adr/016-tag-candidates.md)
- **またたべたい** は投稿に対するトグル（favorite）。UI 上の主役なので一覧・集計で前に出す
- **日本語の部分一致検索**は当面 `LIKE '%…%'`（家族規模。`GET /meals?q=` の一覧フィルタ、ホームの検索 — [ADR-009](adr/009-photo-first-home.md) §1）。D1 の FTS5 は使えるが日本語には trigram tokenizer が要り、D1 での可否は要確認
