import type { ApiFailure, ChatTurn, Meal } from "../api";
import { MAX_LINKS_PER_MEAL, urlRows, type MealFormState } from "./meal-form";
import { sortByRecency } from "./meal-order";

// AI と記録するチャット（requirements 20、ADR-015）の、画面の状態に依らない部分。
// 上限はサーバー（worker/domain/chat.ts）と同じ値で、送ってから断られないようにここでも守る
export const MAX_TURNS_TO_SEND = 12;
export const MAX_RECORDS_TO_SEND = 10;
export const MAX_MESSAGE_CHARS = 5000;
// 1 通で送れる写真。AI が見るのは先頭の 2 枚で、全部が同じ記録に付く（ADR-015 §5）
export const MAX_PHOTOS_PER_MESSAGE = 4;
export const MAX_PHOTOS_TO_AI = 2;

// AI が使えなかった理由。どれでも送った内容はフォームで続けられる（ADR-015 §7）
export type FallbackReason = "ai_unavailable" | "rate_limited" | "failed";

// フォームに写す書きかけ。写真は端末の中の値なので画面の側が別に渡す
export type ChatDraft = { name: string; recipeUrls: string[]; recipeMemo: string };

// 会話の 1 行のうち、サーバーに送るのに要る部分（画面の行はこれを含む）
export type ChatLine =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "fallback" };

// サーバーに送る会話（直近 MAX_TURNS_TO_SEND 通）。AI に届かなかった 1 通とその知らせは入れない —
// フォームで記録したかもしれない料理を、次の 1 通で AI がもう一度記録しないように
export function turnsToSend(lines: readonly ChatLine[], text: string): ChatTurn[] {
  const turns = lines.flatMap((line, i): ChatTurn[] => {
    if (line.kind === "fallback") return [];
    if (line.kind === "user" && lines[i + 1]?.kind === "fallback") return [];
    return [{ role: line.kind, text: line.text }];
  });
  return [...turns, { role: "user" as const, text }].slice(-MAX_TURNS_TO_SEND);
}

// このチャットで記録した記録（AI が直してよいのはこれだけ — ADR-015 §4）。記録した順に並べ、
// 上限を超えたら古いものから外す
export function rememberRecords(
  current: readonly string[],
  written: readonly { id: string }[],
): string[] {
  const ids = [...current];
  for (const { id } of written) if (!ids.includes(id)) ids.push(id);
  return ids.slice(-MAX_RECORDS_TO_SEND);
}

// サーバーの extractUrls と同じ拾い方（日本語の文に続けて書かれた URL も切り出す）
const URL_PATTERN = /https?:\/\/[\w\-.~:/?#[\]@!$&'()*+,;=%]+/gu;
// 書きかけから URL を抜くときは、続く全角の句読点も一緒に抜く（「カレー https://…。」の「。」を料理名に残さない）
const URL_WITH_TRAILING = new RegExp(`${URL_PATTERN.source}[。、！？]*`, "gu");
const MAX_NAME_CHARS = 100;

// AI が使えなかった 1 通をフォームの書きかけにする（ADR-015 §7）: URL はレシピの URL に、
// 残りが短い 1 行なら料理名、それ以外は作り方メモ
export function draftFromMessage(text: string): ChatDraft {
  const found = (text.match(URL_PATTERN) ?? []).map((url) => url.replace(/[.,!?;:'")\]]+$/u, ""));
  const urls = [...new Set(found.filter((url) => URL.canParse(url)))];
  const rest = text
    .replace(URL_WITH_TRAILING, "")
    .replace(/[^\S\n]+/gu, " ")
    .trim();
  const isName = rest !== "" && !rest.includes("\n") && Array.from(rest).length <= MAX_NAME_CHARS;
  return {
    name: isName ? rest : "",
    recipeUrls: urls.slice(0, MAX_LINKS_PER_MEAL),
    recipeMemo: isName ? "" : rest,
  };
}

export function fallbackReason(failure: ApiFailure): FallbackReason {
  if (
    failure.kind === "http" &&
    (failure.type === "ai_unavailable" || failure.type === "rate_limited")
  ) {
    return failure.type;
  }
  return "failed";
}

// チャットで書いた記録を一覧に入れる。直した記録は差し替え、新しい記録は足して、サーバーの並びに戻す
export function upsertMeals(list: readonly Meal[], written: readonly Meal[]): Meal[] {
  const byId = new Map(written.map((m) => [m.id, m]));
  const replaced = list.map((m) => byId.get(m.id) ?? m);
  const added = written.filter((m) => !list.some((l) => l.id === m.id));
  return sortByRecency([...replaced, ...added]);
}

// 書きかけをフォームに写す。空の項目は写さない（フォームに書いてあった分を消さない）
export function applyChatDraft(form: MealFormState, draft: ChatDraft): MealFormState {
  return {
    ...form,
    name: draft.name === "" ? form.name : draft.name,
    recipeUrls: draft.recipeUrls.length === 0 ? form.recipeUrls : urlRows(draft.recipeUrls),
    recipeMemo: draft.recipeMemo === "" ? form.recipeMemo : draft.recipeMemo,
  };
}
