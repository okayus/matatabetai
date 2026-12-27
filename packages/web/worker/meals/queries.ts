import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { drizzle } from "drizzle-orm/d1";
import { mealCooks, mealTags, meals, tags, users } from "../db/schema";
import type { MealLink } from "../domain/link-preview";
import { likePattern, normalizeName, type MealLinks, type MealType } from "../domain/meal";
import { linksByMealIds, urlsByMealIds } from "./links";
import { photosByMealIds, type MealPhotoSummary } from "./photos";

type Db = ReturnType<typeof drizzle>;

export type MealTagSummary = { id: string; name: string };

// 作った人（requirements 17、ADR-012）。記録した人（createdBy / createdByName）とは別物で、
// 0 人なら「作った人は記録していない」（外食や、聞きそびれた回）。スペースを抜けた人の行も
// 残るので、名前は space_members ではなく users から引く
export type MealCookSummary = { userId: string; displayName: string };

// links は貼られた URL のぶんだけ、レシピ → お店・商品 の順に並ぶ（ADR-010 §1）。
// 取得中・失敗も 1 要素として出る（プレーンリンクとして表示される — ADR-007 §5）。
// 入力（URL の配列）と出力（id と取得状態を持つ行）は形が違うので MealLinks は混ぜない。
// 凍結列 recipe_source_type / url / recipe_url / shop_url は API に出さない
export type MealSummary = {
  id: string;
  name: string;
  eatenOn: string;
  mealType: MealType | null;
  recipeMemo: string | null;
  note: string | null;
  mataTabetai: boolean;
  tags: MealTagSummary[];
  cooks: MealCookSummary[];
  photos: MealPhotoSummary[];
  links: MealLink[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
};

// 直近だけ返す（ページングは要件が出てから）。D1 の bound parameter 上限に inArray が収まる値にする
export const MEAL_LIST_LIMIT = 50;

// またたべたい一覧（requirements 9）・タグ検索 AND（requirements 6）・料理名の部分一致
// （requirements 15、ADR-009 §1）は、別リソースではなく同じ一覧の絞り込み。
// 3 つは直交して合成できる（「またたべたいの中からじゃがいもで、名前にカレー」）
export type MealListFilter = {
  tagNames: readonly string[];
  mataTabetaiOnly: boolean;
  // 料理名の部分一致。保存側と同じ正規形（normalizeName）どうしで比べる
  nameQuery: string | undefined;
};

// 一覧・単体で同じ列を返す（表示名は created_by の user 行から引く）
const MEAL_COLUMNS = {
  id: meals.id,
  name: meals.name,
  eatenOn: meals.eatenOn,
  mealType: meals.mealType,
  recipeMemo: meals.recipeMemo,
  note: meals.note,
  mataTabetai: meals.mataTabetai,
  createdBy: meals.createdBy,
  createdByName: users.displayName,
  createdAt: meals.createdAt,
  updatedAt: meals.updatedAt,
} as const;

type MealRow = Omit<MealSummary, "tags" | "cooks" | "photos" | "links">;

// タグ・作った人・写真・リンクを 1 往復ずつでまとめて足す（行ごとに引かない）
async function withRelations(db: Db, rows: MealRow[]): Promise<MealSummary[]> {
  const ids = rows.map((r) => r.id);
  const [tagsByMeal, cooksByMeal, photosByMeal, linksByMeal] = await Promise.all([
    loadMealTags(db, ids),
    loadMealCooks(db, ids),
    photosByMealIds(db, ids),
    linksByMealIds(db, ids),
  ]);
  return rows.map((row) => ({
    ...row,
    tags: tagsByMeal.get(row.id) ?? [],
    cooks: cooksByMeal.get(row.id) ?? [],
    photos: photosByMeal.get(row.id) ?? [],
    links: linksByMeal.get(row.id) ?? [],
  }));
}

export async function listMeals(
  db: Db,
  spaceId: string,
  filter: MealListFilter,
): Promise<MealSummary[]> {
  const keys = filter.tagNames.map(normalizeName);
  const needle = filter.nameQuery === undefined ? "" : normalizeName(filter.nameQuery);
  const rows = await db
    .select(MEAL_COLUMNS)
    .from(meals)
    .innerJoin(users, eq(meals.createdBy, users.id))
    .where(
      and(
        eq(meals.spaceId, spaceId),
        filter.mataTabetaiOnly ? eq(meals.mataTabetai, true) : undefined,
        keys.length === 0 ? undefined : inArray(meals.id, mealIdsWithAllTags(db, spaceId, keys)),
        // SQLite の LIKE は文字単位で、両辺とも正規形なので大文字小文字の差は残っていない
        needle === ""
          ? undefined
          : sql`${meals.nameNormalized} like ${likePattern(needle)} escape '\\'`,
      ),
    )
    .orderBy(desc(meals.eatenOn), desc(meals.createdAt))
    .limit(MEAL_LIST_LIMIT);
  return await withRelations(db, rows);
}

// 編集の応答に使う 1 件版（ADR-008 §1）。一覧と同じ形を返すので、クライアントは
// 行をそのまま差し替えられる。他スペースの id を当てても null = 404
export async function getMeal(
  db: Db,
  spaceId: string,
  mealId: string,
): Promise<MealSummary | null> {
  const rows = await db
    .select(MEAL_COLUMNS)
    .from(meals)
    .innerJoin(users, eq(meals.createdBy, users.id))
    .where(and(eq(meals.id, mealId), eq(meals.spaceId, spaceId)));
  return (await withRelations(db, rows))[0] ?? null;
}

// AI と記録するチャットが「このチャットで記録したもの」を引く（ADR-015 §4）。並びは渡された順
// （AI に見せる記号 A, B, … の順）のまま、他スペースの id と消えた記録は落とす
export async function mealsByIds(
  db: Db,
  spaceId: string,
  mealIds: readonly string[],
): Promise<MealSummary[]> {
  if (mealIds.length === 0) return [];
  const rows = await db
    .select(MEAL_COLUMNS)
    .from(meals)
    .innerJoin(users, eq(meals.createdBy, users.id))
    .where(and(inArray(meals.id, [...mealIds]), eq(meals.spaceId, spaceId)));
  const found = new Map((await withRelations(db, rows)).map((meal) => [meal.id, meal]));
  return mealIds.flatMap((id) => {
    const meal = found.get(id);
    return meal === undefined ? [] : [meal];
  });
}

async function loadMealTags(db: Db, mealIds: string[]): Promise<Map<string, MealTagSummary[]>> {
  const map = new Map<string, MealTagSummary[]>();
  if (mealIds.length === 0) return map;
  const rows = await db
    .select({ mealId: mealTags.mealId, id: tags.id, name: tags.name })
    .from(mealTags)
    .innerJoin(tags, eq(mealTags.tagId, tags.id))
    .where(inArray(mealTags.mealId, mealIds))
    .orderBy(tags.nameNormalized);
  for (const { mealId, id, name } of rows) {
    const list = map.get(mealId) ?? [];
    list.push({ id, name });
    map.set(mealId, list);
  }
  return map;
}

// 作った人。並びは表示名（同名は user id）で、SQLite の BINARY 照合 = クライアントの素の
// 文字列比較と同じ順になる（cookOptionsFor が札を並べるのと同じ規則）。
// space_members には join しない — 抜けた人の「作った」も残す（ADR-012 §2）
export async function loadMealCooks(
  db: Db,
  mealIds: string[],
): Promise<Map<string, MealCookSummary[]>> {
  const map = new Map<string, MealCookSummary[]>();
  if (mealIds.length === 0) return map;
  const rows = await db
    .select({ mealId: mealCooks.mealId, userId: users.id, displayName: users.displayName })
    .from(mealCooks)
    .innerJoin(users, eq(mealCooks.userId, users.id))
    .where(inArray(mealCooks.mealId, mealIds))
    .orderBy(users.displayName, users.id);
  for (const { mealId, ...cook } of rows) {
    const list = map.get(mealId) ?? [];
    list.push(cook);
    map.set(mealId, list);
  }
  return map;
}

// 投稿フォームのサジェスト（requirements 8）。料理名ごとに直近 1 件を返し、選ぶと
// 前回のリンク 2 種 / 作り方メモ / タグを複製できる。件数は requirements「主要クエリ」の LIMIT 20
export const SUGGESTION_LIMIT = 20;

export type MealSuggestion = MealLinks & {
  // 直近の投稿。写真 URL の組み立てと React の key に使う
  mealId: string;
  name: string;
  lastEatenOn: string;
  // 同じ料理名の投稿のどれか 1 つでも「またたべたい」なら立つ
  mataTabetai: boolean;
  tags: MealTagSummary[];
  photo: { id: string; hasThumb: boolean } | null;
};

// 指定タグを「全部」持つ meal の id（requirements のタグ検索 AND）。
// tags は space 単位で一意なので、tags.space_id で絞れば別スペースの meal は入らない
function mealIdsWithAllTags(db: Db, spaceId: string, keys: string[]) {
  return db
    .select({ mealId: mealTags.mealId })
    .from(mealTags)
    .innerJoin(tags, eq(mealTags.tagId, tags.id))
    .where(and(eq(tags.spaceId, spaceId), inArray(tags.nameNormalized, keys)))
    .groupBy(mealTags.mealId)
    .having(sql`count(distinct ${tags.id}) = ${keys.length}`);
}

// 料理名（name_normalized）ごとに直近 1 件へ畳む。GROUP BY + MAX の bare column は
// 同着のときどの行が来るか決まらないので、row_number() で「最新の 1 行」を名指しする。
// スペース全体を舐めるが、家族規模の行数を前提に index（space_id, eaten_on）だけで足りる
export async function listSuggestions(
  db: Db,
  spaceId: string,
  tagNames: readonly string[],
): Promise<MealSuggestion[]> {
  const keys = tagNames.map(normalizeName);
  const ranked = db.$with("ranked").as(
    db
      .select({
        mealId: meals.id,
        name: meals.name,
        lastEatenOn: meals.eatenOn,
        createdAt: meals.createdAt,
        recipeMemo: meals.recipeMemo,
        rank: sql<number>`row_number() over (partition by ${meals.nameNormalized} order by ${meals.eatenOn} desc, ${meals.createdAt} desc)`.as(
          "rank",
        ),
        everMataTabetai:
          sql<number>`max(${meals.mataTabetai}) over (partition by ${meals.nameNormalized})`.as(
            "ever_mata_tabetai",
          ),
      })
      .from(meals)
      .where(
        and(
          eq(meals.spaceId, spaceId),
          keys.length === 0 ? undefined : inArray(meals.id, mealIdsWithAllTags(db, spaceId, keys)),
        ),
      ),
  );

  const rows = await db
    .with(ranked)
    .select({
      mealId: ranked.mealId,
      name: ranked.name,
      lastEatenOn: ranked.lastEatenOn,
      recipeMemo: ranked.recipeMemo,
      everMataTabetai: ranked.everMataTabetai,
    })
    .from(ranked)
    .where(eq(ranked.rank, 1))
    .orderBy(desc(ranked.lastEatenOn), desc(ranked.createdAt))
    .limit(SUGGESTION_LIMIT);

  const ids = rows.map((r) => r.mealId);
  const [tagsByMeal, photosByMeal, urlsByMeal] = await Promise.all([
    loadMealTags(db, ids),
    photosByMealIds(db, ids),
    urlsByMealIds(db, ids),
  ]);
  return rows.map(({ everMataTabetai, ...rest }) => {
    const first = photosByMeal.get(rest.mealId)?.[0];
    const urls = urlsByMeal.get(rest.mealId);
    return {
      ...rest,
      // 引き継ぐのはフォームと同じ形（URL の配列）— サジェストは前回の内容の複製だから
      recipeUrls: urls?.recipeUrls ?? [],
      shopUrls: urls?.shopUrls ?? [],
      mataTabetai: everMataTabetai > 0,
      tags: tagsByMeal.get(rest.mealId) ?? [],
      photo: first ? { id: first.id, hasThumb: first.hasThumb } : null,
    };
  });
}

// 料理名の期間集計（requirements 7「主要クエリ」）。GROUP BY name_normalized 相当を window で
// 書き、表示名と最終日は rank = 1（その名前の直近 1 件）から拾う — bare column の非決定を避ける
// 理由・形とも listSuggestions と同じ（ADR-005 §2）。並びは回数の多い順、同数は直近が先。
// ♥ は期間内のどれかに付いていれば立てる（要件 9「集計で前に出す」は並びではなく印で満たす）
export const MEAL_STATS_LIMIT = 100;

export type MealNameStat = {
  name: string;
  count: number;
  lastEatenOn: string;
  mataTabetai: boolean;
};

export async function aggregateMealNames(
  db: Db,
  spaceId: string,
  range: { from?: string | undefined; to?: string | undefined },
): Promise<MealNameStat[]> {
  const ranked = db.$with("ranked").as(
    db
      .select({
        name: meals.name,
        nameNormalized: meals.nameNormalized,
        lastEatenOn: meals.eatenOn,
        rank: sql<number>`row_number() over (partition by ${meals.nameNormalized} order by ${meals.eatenOn} desc, ${meals.createdAt} desc)`.as(
          "rank",
        ),
        count: sql<number>`count(*) over (partition by ${meals.nameNormalized})`.as("count"),
        everMataTabetai:
          sql<number>`max(${meals.mataTabetai}) over (partition by ${meals.nameNormalized})`.as(
            "ever_mata_tabetai",
          ),
      })
      .from(meals)
      .where(
        and(
          eq(meals.spaceId, spaceId),
          range.from === undefined ? undefined : gte(meals.eatenOn, range.from),
          range.to === undefined ? undefined : lte(meals.eatenOn, range.to),
        ),
      ),
  );

  const rows = await db
    .with(ranked)
    .select({
      name: ranked.name,
      lastEatenOn: ranked.lastEatenOn,
      count: ranked.count,
      everMataTabetai: ranked.everMataTabetai,
    })
    .from(ranked)
    .where(eq(ranked.rank, 1))
    .orderBy(desc(ranked.count), desc(ranked.lastEatenOn), asc(ranked.nameNormalized))
    .limit(MEAL_STATS_LIMIT);
  return rows.map(({ everMataTabetai, ...rest }) => ({
    ...rest,
    mataTabetai: everMataTabetai > 0,
  }));
}

// 食材タグの期間集計（タグクラウド）。料理名の集計と同じ期間・同じ並びの規則で、
// 単位だけが meals から meal_tags に変わる。表示名は group by しているタグ行そのものの列なので
// bare column の非決定は起きない（ADR-005 §2 の心配は「同着の別行から拾う」形にだけ当てはまる）。
// 大きさは回数で決まるので、クラウドに載らない裾は 40 件で切る
export const TAG_STATS_LIMIT = 40;

export type MealTagStat = { id: string; name: string; count: number };

export async function aggregateMealTags(
  db: Db,
  spaceId: string,
  range: { from?: string | undefined; to?: string | undefined },
): Promise<MealTagStat[]> {
  return db
    .select({ id: tags.id, name: tags.name, count: sql<number>`count(*)`.as("count") })
    .from(mealTags)
    .innerJoin(tags, eq(mealTags.tagId, tags.id))
    .innerJoin(meals, eq(mealTags.mealId, meals.id))
    .where(
      and(
        eq(meals.spaceId, spaceId),
        range.from === undefined ? undefined : gte(meals.eatenOn, range.from),
        range.to === undefined ? undefined : lte(meals.eatenOn, range.to),
      ),
    )
    .groupBy(tags.id)
    .orderBy(sql`count(*) desc`, asc(tags.nameNormalized))
    .limit(TAG_STATS_LIMIT);
}

// サジェストの絞り込み候補。よく使う順に返す（家族が最初に触るタグを前に出す）。
// 親 meal を消した後も tags 行は残るので、meal_tags と inner join して使われているものだけ出す
export const TAG_LIST_LIMIT = 50;
// タグ入力の候補は語彙の全部から探す（ADR-016 §2）。応答の大きさの歯止めで、
// 届いたら使われていない方から落ちる
export const TAG_VOCABULARY_LIMIT = 1000;

export async function listSpaceTags(
  db: Db,
  spaceId: string,
  limit: number = TAG_LIST_LIMIT,
): Promise<MealTagSummary[]> {
  return db
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .innerJoin(mealTags, eq(mealTags.tagId, tags.id))
    .where(eq(tags.spaceId, spaceId))
    .groupBy(tags.id)
    .orderBy(sql`count(${mealTags.mealId}) desc`, asc(tags.nameNormalized))
    .limit(limit);
}
