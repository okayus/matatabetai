import { parseTagInput } from "./meal-form";

// タグ欄の候補（requirements 21、ADR-016）。欄の値（1 行の文字列）と語彙から、出す札と、
// 札を押した後の値を決める

// 390px 幅で 3〜4 行に収まる数
export const TAG_CANDIDATE_LIMIT = 12;

// 表記ゆれの比べ方。サーバーの tagKey（worker/domain/chat.ts）と同じ規則で、
// 漢字とかなの違いは寄せない（ADR-016 §3）
export function tagKey(name: string): string {
  return name
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/gu, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

const ENDS_WITH_SEPARATOR = /[、,\s]$/u;

// 欄の値は「確定したタグ + 区切り」の並びで、末尾に区切りの無い最後の語は入力途中（ADR-016 §4）。
// カーソルの位置は見ない
export function splitTagInput(input: string): { entered: string[]; draft: string } {
  const tokens = parseTagInput(input);
  if (ENDS_WITH_SEPARATOR.test(input)) return { entered: tokens, draft: "" };
  return { entered: tokens.slice(0, -1), draft: tokens.at(-1) ?? "" };
}

function joinTagInput(entered: readonly string[], draft: string): string {
  return entered.map((name) => `${name} `).join("") + draft;
}

export type TagCandidate = { name: string; selected: boolean };

// vocabulary はよく使う順。入力途中でなければ上位をそのまま出し、入力途中はその語を含むタグだけに絞って、
// その語で始まるタグを先に出す。確定したタグも候補から外さない（押した札が動かず、続けて隣を押せる）。
// 押された状態にするのは確定したタグだけ — 入力途中の語と同じ札は、押すとその語を確定する
export function tagCandidates(
  vocabulary: readonly { name: string }[],
  input: string,
  limit: number = TAG_CANDIDATE_LIMIT,
): TagCandidate[] {
  const { entered, draft } = splitTagInput(input);
  const enteredKeys = new Set(entered.map(tagKey));
  const draftKey = tagKey(draft);
  const starts: TagCandidate[] = [];
  const contains: TagCandidate[] = [];
  for (const { name } of vocabulary) {
    const key = tagKey(name);
    // draftKey が空なら全部が starts に入り、語彙の順のままになる
    if (!key.includes(draftKey)) continue;
    (key.startsWith(draftKey) ? starts : contains).push({ name, selected: enteredKeys.has(key) });
  }
  return [...starts, ...contains].slice(0, limit);
}

// 札を押した後の欄の値。確定済みのタグなら外す（入力途中の語は残す）。入力途中の語を含むタグなら
// その語を置き換える（表記が語彙にそろう）。含まないタグは札に出ないが、渡されたら末尾に足し、
// 途中の語も 1 つのタグとして残す（打った文字を黙って消さない）
export function toggleTagInput(input: string, name: string): string {
  const { entered, draft } = splitTagInput(input);
  const key = tagKey(name);
  const kept = entered.filter((t) => tagKey(t) !== key);
  if (kept.length < entered.length) return joinTagInput(kept, draft);
  const completes = draft === "" || key.includes(tagKey(draft));
  return joinTagInput(completes ? [...entered, name] : [...entered, draft, name], "");
}
