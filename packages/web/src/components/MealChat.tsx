import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  describeFailure,
  mealPhotoUrl,
  sendChat,
  uploadMealPhoto,
  type Meal,
  type MealPhoto,
} from "../api";
import { formatShortDate, todayLocalDate } from "../format";
import { prepareChatPhoto, type PreparedChatPhoto } from "../lib/image-prep";
import {
  draftFromMessage,
  fallbackReason,
  MAX_MESSAGE_CHARS,
  MAX_PHOTOS_PER_MESSAGE,
  MAX_PHOTOS_TO_AI,
  rememberRecords,
  turnsToSend,
  type ChatDraft,
  type FallbackReason,
} from "../lib/meal-chat";
import { MEAL_TYPE_LABEL } from "../lib/meal-form";

// 選んだ写真。preview はサムネ blob の object URL（送り終えたら・外したら revoke）
export type ChatPhoto = { key: string; prepared: PreparedChatPhoto; previewUrl: string };

// 記録フォームへ渡す書きかけ。渡すたびに新しいオブジェクトにする（フォームは参照で新しい依頼を見分ける）
export type FormHandoff = { draft: ChatDraft; photos: ChatPhoto[] };

type ChatEntry =
  | { kind: "user"; key: string; text: string; photoCount: number }
  | { kind: "assistant"; key: string; text: string; mealIds: string[] }
  // AI に届かなかった 1 通の知らせ。送った内容（写真も）を持ち、1 回だけフォームへ写せる
  | {
      kind: "fallback";
      key: string;
      reason: FallbackReason;
      draft: ChatDraft;
      photos: ChatPhoto[];
      moved: boolean;
    };

const GREETING =
  "何を食べましたか？ 料理名だけ・写真だけ・レシピ（URL か本文）だけでも、AI が料理名と食材のタグを付けてすぐ記録します。違っていたら「豚肉だったよ」のように送ってください。";

const FALLBACK_TEXT: Record<FallbackReason, string> = {
  ai_unavailable:
    "いま AI が使えません（1 日に使える量を超えたか、AI が止まっています）。送った内容をフォームに写して記録できます。",
  rate_limited: "続けて送りすぎました。1 分ほど待ってから送るか、フォームで記録してください。",
  failed: "送れませんでした。電波の良いところでもう一度送るか、フォームで記録してください。",
};

const UNREADABLE_PHOTO =
  "読み込めない写真がありました（HEIC の可能性）。iPhone は 設定 → カメラ → フォーマット → 互換性優先 にするか、JPEG で共有してください。";

// AI と記録するチャット（requirements 20、ADR-015）。投稿ボタンが開く <dialog>（showModal）。
// 会話はこの画面の state だけが持つ: 閉じても残り、再読み込みで消える（§6）。
// フォームと記録の詳細へは、チャットを閉じてから開く — modal を 2 枚重ねず、閉じたときの焦点の戻しが
// 次の modal から焦点を奪わないように、閉じるのは押したその場（ref.close()）で済ませる（§1）
export function MealChat({
  spaceId,
  open,
  homeMeals,
  onClose,
  onWritten,
  onWriteForm,
  onOpenMeal,
}: {
  spaceId: string;
  open: boolean;
  // ホームの一覧。カードは一覧に同じ記録があればそちらを出す（詳細で直した分も映る）
  homeMeals: readonly Meal[] | null;
  onClose: () => void;
  // 記録した・直した記録（写真を送り終えた後の姿）
  onWritten: (meals: Meal[]) => void;
  onWriteForm: (handoff: FormHandoff | null) => void;
  onOpenMeal: (mealId: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  // AI が直してよい記録（このチャットで記録した分）と、書いた時点のその姿
  const [records, setRecords] = useState<string[]>([]);
  const [snapshots, setSnapshots] = useState<ReadonlyMap<string, Meal>>(new Map());
  const [text, setText] = useState("");
  const [pending, setPending] = useState<ChatPhoto[]>([]);
  const [thinking, setThinking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // 開くのも一番下へ送るのも描画の前に（閉じていた間に増えた返事も、開いたときに見えている）
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useLayoutEffect(() => {
    const log = logRef.current;
    if (open && log) log.scrollTop = log.scrollHeight;
  }, [open, entries, thinking]);

  const home = useMemo(() => new Map((homeMeals ?? []).map((m) => [m.id, m])), [homeMeals]);
  const mealOf = (id: string) => home.get(id) ?? snapshots.get(id);

  const closeThen = (next: () => void) => {
    ref.current?.close();
    next();
  };

  const onPickPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    // currentTarget は await の後で使えない。FileList も value 消去で空になるので先に配列へ
    const files = Array.from(e.currentTarget.files ?? []);
    e.currentTarget.value = "";
    if (files.length === 0) return;
    const room = MAX_PHOTOS_PER_MESSAGE - pending.length;
    setNotice(
      files.length > room ? `1 回に送れる写真は ${MAX_PHOTOS_PER_MESSAGE} 枚までです。` : null,
    );
    setPreparing(true);
    let unreadable = false;
    for (const file of files.slice(0, Math.max(0, room))) {
      const prepared = await prepareChatPhoto(file);
      if (!prepared) {
        unreadable = true;
        continue;
      }
      const photo = {
        key: crypto.randomUUID(),
        prepared,
        previewUrl: URL.createObjectURL(prepared.thumb.blob),
      };
      setPending((prev) => [...prev, photo]);
    }
    if (unreadable) setNotice(UNREADABLE_PHOTO);
    setPreparing(false);
  };
  const removePending = (key: string) => {
    setPending((prev) => {
      const target = prev.find((p) => p.key === key);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.key !== key);
    });
  };

  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const message = text.trim();
    const photos = pending;
    if (thinking || preparing || (message === "" && photos.length === 0)) return;
    const turns = turnsToSend(entries, message);
    setEntries((prev) => [
      ...prev,
      { kind: "user", key: crypto.randomUUID(), text: message, photoCount: photos.length },
    ]);
    setText("");
    setPending([]);
    setNotice(null);
    setThinking(true);
    const r = await sendChat(spaceId, {
      today: todayLocalDate(),
      messages: turns,
      records,
      images: photos.slice(0, MAX_PHOTOS_TO_AI).map((p) => p.prepared.aiDataUrl),
    });
    if (r.isErr()) {
      setThinking(false);
      setEntries((prev) => [
        ...prev,
        {
          kind: "fallback",
          key: crypto.randomUUID(),
          reason: fallbackReason(r.error),
          draft: draftFromMessage(message),
          photos,
          moved: false,
        },
      ]);
      return;
    }

    // 写真は AI が選んだ 1 件にだけ、既存の写真の口で送る。付け先が無ければ選んだまま残す（§5）
    const { reply, meals, photoMealId } = r.value;
    const uploaded: MealPhoto[] = [];
    let photoFailure: string | null = null;
    if (photoMealId !== null) {
      for (const p of photos) {
        const up = await uploadMealPhoto(spaceId, photoMealId, p.prepared);
        if (up.isOk()) uploaded.push(up.value);
        else photoFailure = describeFailure(up.error);
      }
      for (const p of photos) URL.revokeObjectURL(p.previewUrl);
    } else if (photos.length > 0) {
      setPending((prev) => [...photos, ...prev]);
    }
    const written = meals.map((m) =>
      m.id === photoMealId ? { ...m, photos: [...m.photos, ...uploaded] } : m,
    );
    setSnapshots((prev) => new Map([...prev, ...written.map((m): [string, Meal] => [m.id, m])]));
    setRecords((prev) => rememberRecords(prev, written));
    setEntries((prev) => [
      ...prev,
      {
        kind: "assistant",
        key: crypto.randomUUID(),
        text: photoFailure === null ? reply : `${reply}\n写真を送れませんでした: ${photoFailure}`,
        mealIds: written.map((m) => m.id),
      },
    ]);
    setThinking(false);
    if (written.length > 0) onWritten(written);
  };

  // 入力欄の書きかけ（と選んだ写真）を持ってフォームへ。何も無ければ空のフォームを開くだけ
  const writeForm = () => {
    const message = text.trim();
    const handoff =
      message === "" && pending.length === 0
        ? null
        : { draft: draftFromMessage(message), photos: pending };
    if (handoff) {
      setText("");
      setPending([]);
    }
    closeThen(() => onWriteForm(handoff));
  };
  const moveToForm = (entry: Extract<ChatEntry, { kind: "fallback" }>) => {
    setEntries((prev) =>
      prev.map((e) => (e.key === entry.key ? { ...entry, moved: true, photos: [] } : e)),
    );
    closeThen(() => onWriteForm({ draft: entry.draft, photos: entry.photos }));
  };

  return (
    <dialog
      ref={ref}
      className="sheet sheet--chat"
      aria-labelledby="mealChatHeading"
      closedby="any"
      onClose={onClose}
      onClick={(e) => {
        // closedby="any" の無い Safari のための背景タップ（中身が dialog を満たしている）
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="chat">
        <div className="sheet__head">
          <h2 id="mealChatHeading">AI と記録</h2>
          <div className="row row--nowrap">
            <button type="button" className="btn btn--small" onClick={writeForm}>
              フォームで書く
            </button>
            <button type="button" className="btn btn--small" onClick={onClose}>
              閉じる
            </button>
          </div>
        </div>
        {/* 新しい行は role="log" が読み上げる。スクロールするのはこの枠だけ（見出しと入力欄は動かない） */}
        <div ref={logRef} className="chat__log" role="log" aria-label="AI との会話">
          <ol className="chat__list" role="list">
            <li className="chat__msg chat__msg--assistant">
              <p>{GREETING}</p>
            </li>
            {entries.map((entry) => (
              <ChatEntryItem
                key={entry.key}
                spaceId={spaceId}
                entry={entry}
                mealOf={mealOf}
                onOpenMeal={(id) => closeThen(() => onOpenMeal(id))}
                onMoveToForm={moveToForm}
              />
            ))}
            {thinking && (
              <li className="chat__msg chat__msg--assistant chat__msg--thinking">考えています…</li>
            )}
          </ol>
        </div>
        <form className="chat__composer" onSubmit={(e) => void send(e)}>
          {pending.length > 0 && (
            <ul className="photo-strip" role="list">
              {pending.map((p, i) => (
                <li key={p.key} className="photo-pending">
                  <img src={p.previewUrl} alt={`送る写真 ${i + 1}`} />
                  <button
                    type="button"
                    className="btn btn--small"
                    onClick={() => removePending(p.key)}
                  >
                    外す<span className="visually-hidden">（送る写真 {i + 1}）</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {notice && (
            <p role="alert" className="alert">
              {notice}
            </p>
          )}
          <label htmlFor="chatMessage" className="visually-hidden">
            メッセージ
          </label>
          <textarea
            id="chatMessage"
            rows={1}
            maxLength={MAX_MESSAGE_CHARS}
            placeholder="料理名・レシピの URL や本文"
            value={text}
            onChange={(e) => setText(e.currentTarget.value)}
            onKeyDown={(e) => {
              // 改行は Enter のまま（日本語入力の確定と取り合わない）。送るのは Ctrl / ⌘ + Enter かボタン
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className="row row--between">
            <label className="btn btn--small chat__photo">
              写真を選ぶ
              <input
                type="file"
                accept="image/*"
                multiple
                className="visually-hidden"
                disabled={preparing || pending.length >= MAX_PHOTOS_PER_MESSAGE}
                onChange={(e) => void onPickPhotos(e)}
              />
            </label>
            <button
              type="submit"
              className="btn btn--primary btn--small"
              disabled={thinking || preparing}
            >
              送る
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function ChatEntryItem({
  spaceId,
  entry,
  mealOf,
  onOpenMeal,
  onMoveToForm,
}: {
  spaceId: string;
  entry: ChatEntry;
  mealOf: (id: string) => Meal | undefined;
  onOpenMeal: (mealId: string) => void;
  onMoveToForm: (entry: Extract<ChatEntry, { kind: "fallback" }>) => void;
}) {
  switch (entry.kind) {
    case "user":
      return (
        <li className="chat__msg chat__msg--user">
          {entry.text !== "" && <p className="pre-wrap">{entry.text}</p>}
          {entry.photoCount > 0 && <p className="hint">写真 {entry.photoCount} 枚</p>}
        </li>
      );
    case "assistant": {
      const meals = entry.mealIds.flatMap((id) => {
        const meal = mealOf(id);
        return meal ? [meal] : [];
      });
      return (
        <li className="chat__msg chat__msg--assistant">
          <p className="pre-wrap">{entry.text}</p>
          {meals.length > 0 && (
            <ul className="chat__cards" role="list">
              {meals.map((meal) => (
                <ChatMealCard
                  key={meal.id}
                  spaceId={spaceId}
                  meal={meal}
                  onOpen={() => onOpenMeal(meal.id)}
                />
              ))}
            </ul>
          )}
        </li>
      );
    }
    case "fallback":
      return (
        <li className="chat__msg chat__msg--fallback">
          <p>{FALLBACK_TEXT[entry.reason]}</p>
          {entry.moved ? (
            <p className="hint">フォームに写しました。</p>
          ) : (
            <button type="button" className="btn btn--small" onClick={() => onMoveToForm(entry)}>
              この内容をフォームで書く
            </button>
          )}
        </li>
      );
  }
}

// AI が記録した・直した記録。間違いはここから詳細を開いて手で直せる（requirements 20）
function ChatMealCard({
  spaceId,
  meal,
  onOpen,
}: {
  spaceId: string;
  meal: Meal;
  onOpen: () => void;
}) {
  const photo = meal.photos[0];
  return (
    <li className="chat-card">
      {photo ? (
        <img
          className="chat-card__media"
          src={mealPhotoUrl(spaceId, meal.id, photo.id, photo.hasThumb ? "thumb" : undefined)}
          alt=""
          decoding="async"
        />
      ) : (
        <span className="chat-card__media chat-card__media--blank" aria-hidden="true">
          🍚
        </span>
      )}
      <div className="stack stack--tight chat-card__body">
        <p className="chat-card__name">
          {meal.mataTabetai && (
            <>
              <span className="chat-card__mata" aria-hidden="true">
                ♥{" "}
              </span>
              <span className="visually-hidden">またたべたい。</span>
            </>
          )}
          {meal.name}
        </p>
        <p className="hint">
          {formatShortDate(meal.eatenOn)}
          {meal.mealType && `・${MEAL_TYPE_LABEL[meal.mealType]}`}
        </p>
        {meal.tags.length > 0 && (
          <div className="row">
            {meal.tags.map((t) => (
              <span key={t.id} className="badge">
                {t.name}
              </span>
            ))}
          </div>
        )}
        <button type="button" className="btn btn--small chat-card__open" onClick={onOpen}>
          くわしく・直す<span className="visually-hidden">（{meal.name}）</span>
        </button>
      </div>
    </li>
  );
}
