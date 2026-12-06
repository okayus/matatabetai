import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { errorBody, errorStatus, parseWith } from "../domain/errors";
import { TagListQuery } from "../domain/meal";
import type { SpaceEnv } from "../env";
import { listSpaceTags, TAG_LIST_LIMIT, TAG_VOCABULARY_LIMIT } from "../meals/queries";

// /api/spaces/:spaceId/tags — スペースで使われているタグを、よく使う順に返す。既定は絞り込みの札に
// 出す上位だけ、?all=1 はタグ入力の候補が使う全部（ADR-016 §2）。
// spaceMiddleware の内側なので、他スペースのタグは存在ごと見えない
export const tagRoutes = new Hono<SpaceEnv>().get("/", async (c) => {
  const q = parseWith(TagListQuery, { all: c.req.query("all") });
  if (q.isErr()) return c.json(errorBody(q.error), errorStatus(q.error));
  const limit = q.value.all ? TAG_VOCABULARY_LIMIT : TAG_LIST_LIMIT;
  return c.json(await listSpaceTags(drizzle(c.env.DB), c.var.spaceId, limit));
});
