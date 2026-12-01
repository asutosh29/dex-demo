import type { DynamicToolUIPart, ToolUIPart, UIMessage } from "ai";
import type { ToolCall } from "~/components/chat/tool-ui/tools";

/** A tool call part as it arrives in a chat message. */
export type ToolPart = ToolUIPart | DynamicToolUIPart;

type Part = UIMessage["parts"][number];

export const isToolPart = (part: Part): part is ToolPart =>
  part.type.startsWith("tool-") || part.type === "dynamic-tool";

/** The agent's key for the tool: `tool-searchItems` → `searchItems`. */
export const toolNameOf = (part: ToolPart): string =>
  part.type === "dynamic-tool" ? part.toolName : part.type.slice(5);

/*
 * Why a tool failed, in plain words for the reader. The server's messages
 * are written for the model ("Call view_collections to list yours."), so
 * they are never shown; the code picks the reason instead.
 */
const REASONS: Record<string, string> = {
  COLLECTION_NOT_FOUND: "That collection doesn't exist or you can't open it.",
  NESTING_TOO_DEEP: "Collections can only be nested one level deep.",
  FORBIDDEN: "You don't have permission to do that.",
  FREE_WEB_CALLS_EXHAUSTED: "The free web searches are used up.",
  FREE_ALLOWANCE_EXHAUSTED: "The free messages are used up.",
  PROVIDER_RATE_LIMITED: "The model provider is rate-limiting requests.",
  PROVIDER_ERROR: "The model provider returned an error.",
};

export const GENERIC_TOOL_REASON = "Something went wrong while running it.";
export const INVALID_INPUT_REASON = "It was called with input it can't use.";
export const DENIED_REASON = "It wasn't approved.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The plain reason when a tool returned its error result instead of data,
 * else null. Covers the Dex/web tools' `{ error: { code, message } }`
 * (mirrors `toolErrorSchema` on the server) and Mastra's input validation
 * failure `{ error: true, message }`.
 */
export function toolErrorReason(output: unknown): string | null {
  if (!isRecord(output)) return null;
  const { error } = output;
  if (isRecord(error) && typeof error.code === "string") {
    return REASONS[error.code] ?? GENERIC_TOOL_REASON;
  }
  if (error === true) return INVALID_INPUT_REASON;
  return null;
}

/** Reason for a call that threw: its text is never shown as is. */
function thrownReason(errorText: string | undefined): string {
  if (!errorText) return GENERIC_TOOL_REASON;
  try {
    return toolErrorReason(JSON.parse(errorText)) ?? GENERIC_TOOL_REASON;
  } catch {
    return GENERIC_TOOL_REASON;
  }
}

/**
 * A tool part as a line in the chat. `live` is whether its message can
 * still make progress; a call still running in a message that can't (the
 * run was stopped or ended) was cut off.
 */
export function toToolCall(part: ToolPart, live: boolean): ToolCall {
  const base = {
    id: part.toolCallId,
    tool: toolNameOf(part),
    input: isRecord(part.input) ? part.input : undefined,
  };
  switch (part.state) {
    case "output-available": {
      const reason = toolErrorReason(part.output);
      return reason
        ? { ...base, state: "error", error: reason }
        : { ...base, state: "done", output: part.output };
    }
    case "output-error":
      return { ...base, state: "error", error: thrownReason(part.errorText) };
    case "output-denied":
      return { ...base, state: "error", error: DENIED_REASON };
    default:
      return { ...base, state: live ? "running" : "interrupted" };
  }
}

/** A message's parts in render order, with back-to-back tool calls as runs. */
export type PartSegment =
  | { kind: "part"; part: Part; index: number }
  | { kind: "tools"; parts: ToolPart[] };

/**
 * Splits a message's parts into segments. Tool parts that follow each
 * other form one run (unless `standalone` says a tool renders on its own,
 * like gen-UI tools). Only something the reader sees between two calls
 * breaks a run: text with content, or a standalone tool. Parts rendered
 * elsewhere or not at all (reasoning, step boundaries) don't.
 */
export function segmentParts(
  parts: readonly Part[],
  standalone: (part: ToolPart) => boolean = () => false,
): PartSegment[] {
  const segments: PartSegment[] = [];
  parts.forEach((part, index) => {
    if (isToolPart(part) && !standalone(part)) {
      const last = segments.at(-1);
      if (last?.kind === "tools") last.parts.push(part);
      else segments.push({ kind: "tools", parts: [part] });
      return;
    }
    const visible =
      (part.type === "text" && part.text.trim() !== "") || isToolPart(part);
    if (visible) segments.push({ kind: "part", part, index });
  });
  return segments;
}

/** Splits calls into runs of the same tool back to back. */
export function runsOf(calls: ToolCall[]): ToolCall[][] {
  const runs: ToolCall[][] = [];
  for (const call of calls) {
    const last = runs.at(-1);
    if (last && last[0]!.tool === call.tool) last.push(call);
    else runs.push([call]);
  }
  return runs;
}
