import { describe, expect, it } from "vite-plus/test";
import type { Meal } from "../api";
import {
  applyChatDraft,
  draftFromMessage,
  fallbackReason,
  rememberRecords,
  turnsToSend,
  upsertMeals,
  type ChatLine,
} from "./meal-chat";
import { emptyMealForm } from "./meal-form";

const RECIPE = "https://recipe.example.com/curry";

const meal = (over: Partial<Meal> = {}): Meal => ({
  id: "m1",
  name: "カレー",
  eatenOn: "2026-12-05",
  mealType: null,
  recipeMemo: null,
  note: null,
  mataTabetai: false,
  tags: [],
  cooks: [],
  photos: [],
  links: [],
  createdBy: "u1",
  createdByName: "かぞく",
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-05T10:00:00.000Z",
  ...over,
});

describe("turnsToSend", () => {
  it("会話を役と文の並びにして、いま送る 1 通を最後に足す", () => {
    const lines: ChatLine[] = [
      { kind: "user", text: "肉じゃが" },
      { kind: "assistant", text: "「肉じゃが」を記録しました。" },
    ];
    expect(turnsToSend(lines, "豚肉だったよ")).toEqual([
      { role: "user", text: "肉じゃが" },
      { role: "assistant", text: "「肉じゃが」を記録しました。" },
      { role: "user", text: "豚肉だったよ" },
    ]);
  });

  it("AI に届かなかった 1 通とその知らせは送らない", () => {
    const lines: ChatLine[] = [
      { kind: "user", text: "カレー" },
      { kind: "fallback" },
      { kind: "user", text: "肉じゃが" },
      { kind: "assistant", text: "「肉じゃが」を記録しました。" },
    ];
    expect(turnsToSend(lines, "昨日だった").map((t) => t.text)).toEqual([
      "肉じゃが",
      "「肉じゃが」を記録しました。",
      "昨日だった",
    ]);
  });

  it("送るのは直近の 12 通まで", () => {
    const lines: ChatLine[] = Array.from({ length: 20 }, (_, i) =>
      i % 2 === 0 ? { kind: "user", text: `料理${i}` } : { kind: "assistant", text: `返事${i}` },
    );
    const turns = turnsToSend(lines, "最後");
    expect(turns).toHaveLength(12);
    expect(turns.at(-1)).toEqual({ role: "user", text: "最後" });
    expect(turns[0]).toEqual({ role: "assistant", text: "返事9" });
  });
});

describe("rememberRecords", () => {
  it("記録した順に足し、同じ記録は 1 回、上限を超えたら古いものから外す", () => {
    expect(rememberRecords(["a", "b"], [{ id: "b" }, { id: "c" }])).toEqual(["a", "b", "c"]);
    const ten = Array.from({ length: 10 }, (_, i) => `m${i}`);
    expect(rememberRecords(ten, [{ id: "new" }])).toEqual([...ten.slice(1), "new"]);
  });
});

describe("draftFromMessage", () => {
  it("短い 1 行は料理名、URL はレシピの URL", () => {
    expect(draftFromMessage("カレー")).toEqual({ name: "カレー", recipeUrls: [], recipeMemo: "" });
    expect(draftFromMessage(`${RECIPE}`)).toEqual({
      name: "",
      recipeUrls: [RECIPE],
      recipeMemo: "",
    });
    expect(draftFromMessage(`カレー ${RECIPE}。`)).toEqual({
      name: "カレー",
      recipeUrls: [RECIPE],
      recipeMemo: "",
    });
  });

  it("複数行や長い文は作り方メモにする", () => {
    const recipe = "材料: じゃがいも\n1. 煮る";
    expect(draftFromMessage(recipe)).toEqual({ name: "", recipeUrls: [], recipeMemo: recipe });
    const long = "あ".repeat(101);
    expect(draftFromMessage(long)).toEqual({ name: "", recipeUrls: [], recipeMemo: long });
  });

  it("同じ URL は 1 本にし、フォームの上限で切る", () => {
    const urls = Array.from({ length: 8 }, (_, i) => `https://e.example.com/${i}`);
    expect(draftFromMessage(`${RECIPE} ${RECIPE}`).recipeUrls).toEqual([RECIPE]);
    expect(draftFromMessage(urls.join("\n")).recipeUrls).toEqual(urls.slice(0, 6));
  });
});

describe("fallbackReason", () => {
  it("AI が使えない・送りすぎは名前で、それ以外の失敗は一括りにする", () => {
    expect(fallbackReason({ kind: "http", status: 503, type: "ai_unavailable", message: "" })).toBe(
      "ai_unavailable",
    );
    expect(fallbackReason({ kind: "http", status: 429, type: "rate_limited", message: "" })).toBe(
      "rate_limited",
    );
    expect(fallbackReason({ kind: "http", status: 500, type: "internal", message: "" })).toBe(
      "failed",
    );
    expect(fallbackReason({ kind: "network", message: "offline" })).toBe("failed");
  });
});

describe("upsertMeals", () => {
  it("直した記録は差し替え、新しい記録は足して、食べた日の新しい順に並べ直す", () => {
    const list = [
      meal({ id: "a", eatenOn: "2026-12-04" }),
      meal({ id: "b", eatenOn: "2026-12-01" }),
    ];
    const written = [
      meal({ id: "b", name: "肉じゃが", eatenOn: "2026-12-05" }),
      meal({ id: "c", eatenOn: "2026-12-03" }),
    ];
    expect(upsertMeals(list, written).map((m) => [m.id, m.name])).toEqual([
      ["b", "肉じゃが"],
      ["a", "カレー"],
      ["c", "カレー"],
    ]);
  });
});

describe("applyChatDraft", () => {
  it("書きかけの空でない項目だけをフォームに写す", () => {
    const form = { ...emptyMealForm("2026-12-05"), name: "書きかけ", recipeMemo: "メモ" };
    expect(applyChatDraft(form, { name: "", recipeUrls: [RECIPE], recipeMemo: "" })).toEqual({
      ...form,
      recipeUrls: [RECIPE],
    });
    expect(applyChatDraft(form, { name: "カレー", recipeUrls: [], recipeMemo: "" }).name).toBe(
      "カレー",
    );
  });
});
