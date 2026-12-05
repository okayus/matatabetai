import { err, ResultAsync } from "neverthrow";
import { CHAT_MODEL, CHAT_TOOLS, readAiReply, type AiMessage, type AiReply } from "../domain/chat";

const AI_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_TOKENS = 1024;

function describeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function topLevelKeys(raw: unknown): string {
  return typeof raw === "object" && raw !== null ? Object.keys(raw).join(",") : typeof raw;
}

// Workers AI を 1 通につき 1 回だけ呼ぶ（ADR-015 §2）。失敗の理由は問わず ai_unavailable に畳む —
// その日の無料枠の使い切り（3036 / 3040）・タイムアウト・ローカル（AI binding はリモートでしか
// 動かない — §8）のどれでも、利用者にできるのは「フォームで続ける」だけ。
// ログには失敗の文言と応答の形だけを残し、会話の中身は残さない（§6）
export function askAssistant(
  ai: Ai,
  messages: AiMessage[],
  requireTool: boolean,
): ResultAsync<AiReply, "ai_unavailable"> {
  return ResultAsync.fromThrowable(
    () =>
      ai.run(
        CHAT_MODEL,
        {
          messages,
          tools: CHAT_TOOLS,
          tool_choice: requireTool ? "required" : "auto",
          temperature: 0.2,
          max_completion_tokens: MAX_OUTPUT_TOKENS,
          chat_template_kwargs: { enable_thinking: false },
        },
        { signal: AbortSignal.timeout(AI_TIMEOUT_MS), tags: ["matatabetai-chat"] },
      ),
    (e): "ai_unavailable" => {
      console.error("[chat] ai failed", describeError(e));
      return "ai_unavailable";
    },
  )().andThen((raw) =>
    readAiReply(raw).orElse(() => {
      console.error("[chat] ai reply unreadable", topLevelKeys(raw));
      return err("ai_unavailable" as const);
    }),
  );
}
