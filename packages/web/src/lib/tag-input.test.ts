import { describe, expect, it } from "vite-plus/test";
import { formatTagInput } from "./meal-form";
import { splitTagInput, tagCandidates, tagKey, toggleTagInput } from "./tag-input";

// よく使う順に並んだ語彙
const vocabulary = ["玉ねぎ", "じゃがいも", "にんじん", "新じゃが", "たまご", "トマト"].map(
  (name) => ({
    name,
  }),
);
const names = (input: string, limit?: number) =>
  tagCandidates(vocabulary, input, limit).map((c) => c.name);
const selected = (input: string) =>
  tagCandidates(vocabulary, input)
    .filter((c) => c.selected)
    .map((c) => c.name);

describe("tagKey", () => {
  it("全角と半角・大文字と小文字・ひらがなとカタカナの違いを同じに扱う", () => {
    expect(tagKey("ﾄﾏﾄ")).toBe(tagKey("とまと"));
    expect(tagKey("トマト")).toBe(tagKey("とまと"));
    expect(tagKey(" Ｔｏｍａｔｏ ")).toBe("tomato");
  });

  it("漢字とかなは寄せない", () => {
    expect(tagKey("玉ねぎ")).not.toBe(tagKey("たまねぎ"));
  });
});

describe("splitTagInput", () => {
  it("末尾に区切りの無い最後の語が入力途中", () => {
    expect(splitTagInput("じゃがいも たま")).toEqual({ entered: ["じゃがいも"], draft: "たま" });
  });

  it("区切り（空白・全角スペース・読点・カンマ）で終わっていれば全部が確定", () => {
    for (const end of [" ", "　", "、", ","]) {
      expect(splitTagInput(`じゃがいも たまご${end}`)).toEqual({
        entered: ["じゃがいも", "たまご"],
        draft: "",
      });
    }
  });

  it("空の欄には確定も入力途中も無い", () => {
    expect(splitTagInput("")).toEqual({ entered: [], draft: "" });
  });

  it("引き継ぎ・編集の初期値（formatTagInput）は全部が確定として読まれる", () => {
    expect(
      splitTagInput(
        formatTagInput([
          { id: "t1", name: "じゃがいも" },
          { id: "t2", name: "牛肉" },
        ]),
      ),
    ).toEqual({ entered: ["じゃがいも", "牛肉"], draft: "" });
  });
});

describe("tagCandidates", () => {
  it("入力途中でなければ語彙の順（よく使う順）のまま、上限まで", () => {
    expect(names("", 3)).toEqual(["玉ねぎ", "じゃがいも", "にんじん"]);
    expect(names("玉ねぎ ", 3)).toEqual(["玉ねぎ", "じゃがいも", "にんじん"]);
  });

  it("入力途中は、その語を含むタグだけに絞る。その語で始まるタグが先（それぞれ語彙の順）", () => {
    expect(names("じゃが")).toEqual(["じゃがいも", "新じゃが"]);
    expect(names("玉ねぎ じゃが")).toEqual(["じゃがいも", "新じゃが"]);
    expect(names("ま")).toEqual(["たまご", "トマト"]);
    expect(names("ま", 1)).toEqual(["たまご"]);
  });

  it("ひらがなで打ってもカタカナのタグに当たる", () => {
    expect(names("とま")).toEqual(["トマト"]);
  });

  it("語彙に無い語を打っている間は、札を出さない", () => {
    expect(names("ズッキーニ")).toEqual([]);
  });

  it("押された状態になるのは確定したタグだけ（表記が違っても同じタグ）", () => {
    expect(selected("じゃがいも とまと ")).toEqual(["じゃがいも", "トマト"]);
  });

  it("入力途中の語と同じ札は押された状態にしない（押すとその語を確定する札）", () => {
    expect(tagCandidates(vocabulary, "じゃがいも たまご")).toEqual([
      { name: "たまご", selected: false },
    ]);
  });

  it("入力途中の語が確定済みのタグに当たれば、その札は押された状態で出る", () => {
    expect(tagCandidates(vocabulary, "じゃがいも じゃが")).toEqual([
      { name: "じゃがいも", selected: true },
      { name: "新じゃが", selected: false },
    ]);
  });
});

describe("toggleTagInput", () => {
  it("入っていないタグは末尾に足し、区切りで終える（続けて次のタグを打てる）", () => {
    expect(toggleTagInput("", "玉ねぎ")).toBe("玉ねぎ ");
    expect(toggleTagInput("じゃがいも ", "玉ねぎ")).toBe("じゃがいも 玉ねぎ ");
  });

  it("入力途中の語を含むタグは、その語を置き換える（表記が語彙にそろう）", () => {
    expect(toggleTagInput("じゃがいも たま", "たまご")).toBe("じゃがいも たまご ");
    expect(toggleTagInput("とま", "トマト")).toBe("トマト ");
  });

  it("入力途中の語を含まないタグ（札には出ない）は末尾に足し、途中の語もタグとして残す（打った文字を消さない）", () => {
    expect(toggleTagInput("ズッキーニ", "玉ねぎ")).toBe("ズッキーニ 玉ねぎ ");
  });

  it("確定したタグをもう一度押すと外れる（表記が違っても同じタグ。入力途中の語は残る）", () => {
    expect(toggleTagInput("じゃがいも 玉ねぎ ", "じゃがいも")).toBe("玉ねぎ ");
    expect(toggleTagInput("とまと たま", "トマト")).toBe("たま");
    expect(toggleTagInput("玉ねぎ ", "玉ねぎ")).toBe("");
  });

  it("読点やカンマで区切ってあった欄は、空白区切りにそろえて返す", () => {
    expect(toggleTagInput("じゃがいも、牛肉,", "玉ねぎ")).toBe("じゃがいも 牛肉 玉ねぎ ");
  });
});
