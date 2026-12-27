import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { ResultAsync } from "neverthrow";
import { askAssistant } from "../chat/assistant";
import {
  buildAiMessages,
  ChatRequest,
  composeReply,
  extractUrls,
  latestMessage,
  MAX_CHAT_URLS,
  planActions,
  type ActionOutcome,
  type ChatAction,
  type ChatContext,
  type ChatPage,
} from "../domain/chat";
import { errorBody, errorStatus, parseWith, type AppError } from "../domain/errors";
import type { LinkPreviewSnapshot } from "../domain/link-preview";
import type { SpaceEnv } from "../env";
import { createMeal, setMataTabetai, updateMeal } from "../meals/commands";
import { fetchSnapshot, runLinkPreviewJobs } from "../meals/links";
import {
  getMeal,
  listSpaceTags,
  listSuggestions,
  mealsByIds,
  type MealSummary,
} from "../meals/queries";
import { listMembers } from "../spaces/queries";

type Ctx = Context<SpaceEnv>;

function fail(c: Ctx, error: AppError) {
  return c.json(errorBody(error), errorStatus(error));
}

function describeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// 上限の確認そのものが転んだら通す（fail-open）。AI の無料枠を使い切っても、
// 返るのは 503 とフォームへの案内だけ（ADR-015 §7）
function withinRateLimit(limiter: RateLimit, key: string): Promise<boolean> {
  return ResultAsync.fromThrowable(
    () => limiter.limit({ key }),
    (e) => console.error("[chat] rate limiter failed", describeError(e)),
  )()
    .map((outcome) => outcome.success)
    .unwrapOr(true);
}

// AI に見せる文脈（ADR-015 §3）。送られた URL のページは D1 と並べて取りに行く
async function loadContext(
  c: Ctx,
  req: ChatRequest,
  urls: readonly string[],
): Promise<ChatContext> {
  const db = drizzle(c.env.DB);
  const [members, vocabulary, recentDishes, records, pages] = await Promise.all([
    listMembers(db, c.var.spaceId),
    listSpaceTags(db, c.var.spaceId),
    listSuggestions(db, c.var.spaceId, []),
    mealsByIds(db, c.var.spaceId, req.records),
    Promise.all(
      urls.map(async (url): Promise<ChatPage> => ({ url, snapshot: await fetchSnapshot(url) })),
    ),
  ]);
  return {
    today: req.today,
    senderId: c.var.userId,
    members,
    vocabulary,
    recentDishes,
    records,
    pages,
  };
}

type Written = { outcome: ActionOutcome; meal: MealSummary | null; withPhotos: boolean };

// 書くのは画面のフォームと同じ経路（createMeal / updateMeal / setMataTabetai）。プレビューは
// AI に見せるために取ったページを使い回す（同じ URL を 2 回取りに行かない — ADR-015 §4）
async function write(
  c: Ctx,
  action: Exclude<ChatAction, { kind: "rejected" }>,
  prefetched: ReadonlyMap<string, LinkPreviewSnapshot | null>,
): Promise<Written> {
  const { DB, PHOTOS_BUCKET } = c.env;
  const now = new Date().toISOString();
  if (action.kind === "record") {
    const created = await createMeal(DB, c.var.spaceId, c.var.userId, action.input, now);
    if (action.mataTabetai) await setMataTabetai(DB, c.var.spaceId, created.id, true, now);
    if (created.previewTargets.length > 0) {
      c.executionCtx.waitUntil(
        runLinkPreviewJobs(
          DB,
          PHOTOS_BUCKET,
          c.var.spaceId,
          created.id,
          created.previewTargets,
          prefetched,
        ),
      );
    }
    const meal = await getMeal(drizzle(DB), c.var.spaceId, created.id);
    return {
      outcome: meal === null ? { kind: "failed" } : { kind: "recorded", name: meal.name },
      meal,
      withPhotos: action.withPhotos,
    };
  }
  const targets = await updateMeal(
    DB,
    PHOTOS_BUCKET,
    c.var.spaceId,
    action.mealId,
    action.input,
    now,
  );
  // 送る直前に家族が消した
  if (targets === null)
    return {
      outcome: { kind: "rejected", reason: "unknown_record" },
      meal: null,
      withPhotos: false,
    };
  if (action.mataTabetai !== null)
    await setMataTabetai(DB, c.var.spaceId, action.mealId, action.mataTabetai, now);
  if (targets.length > 0) {
    c.executionCtx.waitUntil(
      runLinkPreviewJobs(DB, PHOTOS_BUCKET, c.var.spaceId, action.mealId, targets, prefetched),
    );
  }
  const meal = await getMeal(drizzle(DB), c.var.spaceId, action.mealId);
  return {
    outcome:
      meal === null
        ? { kind: "rejected", reason: "unknown_record" }
        : { kind: "updated", name: meal.name },
    meal,
    withPhotos: action.withPhotos,
  };
}

// 1 件ずつ順に書く。途中で転んでも、それまでに書けた分は返事とカードに出す
async function writeAll(
  c: Ctx,
  actions: readonly ChatAction[],
  prefetched: ReadonlyMap<string, LinkPreviewSnapshot | null>,
): Promise<Written[]> {
  const written: Written[] = [];
  for (const action of actions) {
    if (action.kind === "rejected") {
      written.push({
        outcome: { kind: "rejected", reason: action.reason },
        meal: null,
        withPhotos: false,
      });
      continue;
    }
    const result = await ResultAsync.fromThrowable(
      () => write(c, action, prefetched),
      (e) => console.error("[chat] write failed", action.kind, describeError(e)),
    )();
    written.push(result.unwrapOr({ outcome: { kind: "failed" }, meal: null, withPhotos: false }));
  }
  return written;
}

// /api/spaces/:spaceId/chat — AI と記録する（requirements 20、ADR-015）。会話はクライアントが持ち、
// 1 通ごとに直近の文と「このチャットで記録した記録」を送ってくる。AI は 1 回だけ呼び、
// その道具の呼び出しを planActions が検証してから書く。返事の文はサーバーが組み立てる
export const chatRoutes = new Hono<SpaceEnv>().post("/", async (c) => {
  const startedAt = Date.now();
  if (!(await withinRateLimit(c.env.CHAT_RATE_LIMITER, c.var.userId)))
    return fail(c, { type: "rate_limited" });
  const parsed = parseWith(ChatRequest, await c.req.json().catch(() => undefined));
  if (parsed.isErr()) return fail(c, parsed.error);
  const req = parsed.value;
  const message = latestMessage(req);
  const urls = extractUrls(message, MAX_CHAT_URLS);
  const ctx = await loadContext(c, req, urls);

  // 写真か URL だけの 1 通は記録してほしい 1 通。聞き返さずに記録させる（ADR-015 §2）
  const reply = await askAssistant(
    c.env.AI,
    buildAiMessages(ctx, req),
    req.images.length > 0 || urls.length > 0,
  );
  if (reply.isErr()) return fail(c, { type: reply.error });

  const actions = planActions(reply.value.calls, {
    today: req.today,
    message,
    urls,
    hasImages: req.images.length > 0,
    members: ctx.members,
    vocabulary: ctx.vocabulary,
    records: ctx.records,
  });
  const prefetched = new Map(ctx.pages.map((p) => [p.url, p.snapshot]));
  const written = await writeAll(c, actions, prefetched);
  const meals = written.flatMap((w) => (w.meal === null ? [] : [w.meal]));
  const photoMealId = written.find((w) => w.withPhotos && w.meal !== null)?.meal?.id ?? null;

  console.log("[chat]", {
    ms: Date.now() - startedAt,
    turns: req.messages.length,
    images: req.images.length,
    urls: urls.length,
    records: ctx.records.length,
    calls: reply.value.calls.length,
    outcomes: written.map((w) =>
      w.outcome.kind === "rejected" ? w.outcome.reason : w.outcome.kind,
    ),
    usage: reply.value.usage,
  });
  return c.json({
    reply: composeReply(
      written.map((w) => w.outcome),
      reply.value.text,
    ),
    meals,
    photoMealId,
  });
});
