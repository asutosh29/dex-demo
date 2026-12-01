import { MockLanguageModelV3, simulateReadableStream } from "ai/test";
import { vi } from "vitest";

type StreamResult = Awaited<ReturnType<MockLanguageModelV3["doStream"]>>;
type StreamPart =
  StreamResult["stream"] extends ReadableStream<infer P> ? P : never;

const usage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

/**
 * One scripted model step: answer with text, call a tool, fail mid-stream
 * after some text, fail before producing any output, or reject the call
 * itself the way a provider SDK does on an HTTP error (`APICallError`).
 * A step that answers can carry the provider's HTTP response headers.
 */
export type ScriptedStep =
  | { text: string; responseHeaders?: Record<string, string> }
  | {
      toolCall: { toolName: string; input: unknown; toolCallId?: string };
      responseHeaders?: Record<string, string>;
    }
  | { failWith: unknown }
  | { failBeforeOutput: unknown }
  | { rejectWith: unknown };

function streamParts(
  step: Exclude<ScriptedStep, { rejectWith: unknown }>,
): StreamPart[] {
  if ("failBeforeOutput" in step) {
    return [{ type: "error", error: step.failBeforeOutput }];
  }
  if ("failWith" in step) {
    return [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "Partial answer" },
      { type: "error", error: step.failWith },
    ];
  }
  if ("text" in step) {
    return [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: step.text },
      { type: "text-end", id: "t1" },
      { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
    ];
  }
  const { toolName, input, toolCallId = "call-1" } = step.toolCall;
  return [
    {
      type: "tool-call",
      toolCallId,
      toolName,
      input: JSON.stringify(input),
    },
    {
      type: "finish",
      finishReason: { unified: "tool-calls", raw: "tool_calls" },
      usage,
    },
  ];
}

const TITLE = "Mock thread title";

/**
 * An AI SDK mock model that streams `steps` in order, one per agent call.
 * Calls made without tools (Mastra's background thread-title generation)
 * get a fixed title and do not consume the script; agent calls beyond the
 * script also get a plain reply, so nothing falls through to a provider.
 */
export function scriptedModel(steps: ScriptedStep[]) {
  let calls = 0;
  return new MockLanguageModelV3({
    doStream: async ({ tools }) => {
      const step: ScriptedStep = !tools?.length
        ? { text: TITLE }
        : (steps[calls++] ?? { text: "(end of script)" });
      if ("rejectWith" in step) throw step.rejectWith;
      return {
        stream: simulateReadableStream<StreamPart>({
          chunks: streamParts(step),
        }),
        ...("responseHeaders" in step && {
          response: { headers: step.responseHeaders },
        }),
      };
    },
    doGenerate: async () => ({
      content: [{ type: "text", text: TITLE }],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      warnings: [],
    }),
  });
}

/**
 * Replaces global `fetch` so any request leaving localhost is recorded and
 * rejected. Returns the list of blocked URLs; tests assert it stays empty.
 */
export function blockExternalFetch() {
  const blocked: string[] = [];
  const realFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
        return realFetch(input, init);
      }
      blocked.push(url.toString());
      throw new Error(`Blocked external request in test: ${url}`);
    },
  );
  return blocked;
}
