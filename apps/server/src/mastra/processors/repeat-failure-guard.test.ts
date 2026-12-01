import { describe, expect, it } from "vitest";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { MockLanguageModelV3 } from "ai/test";
import { z } from "zod";
import { RepeatFailureGuardProcessor } from "./repeat-failure-guard";

type Call = { toolName: string; input: Record<string, unknown> };
type Prompt = MockLanguageModelV3["doGenerateCalls"][number]["prompt"];

const usage = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

/**
 * A model that makes the scripted tool calls one per step, then answers.
 * Every prompt it receives is kept on `doGenerateCalls`.
 */
function scriptedModel(calls: Call[]) {
  let step = 0;
  return new MockLanguageModelV3({
    doGenerate: async () => {
      const call = calls[step];
      step += 1;
      if (!call) {
        return {
          content: [{ type: "text", text: "done" }],
          finishReason: { unified: "stop", raw: "stop" },
          usage,
          warnings: [],
        };
      }
      return {
        content: [
          {
            type: "tool-call",
            toolCallId: `call-${step}`,
            toolName: call.toolName,
            input: JSON.stringify(call.input),
          },
        ],
        finishReason: { unified: "tool-calls", raw: "tool_calls" },
        usage,
        warnings: [],
      };
    },
  });
}

/** A tool that fails like a Dex tool: the error comes back as its output. */
function failingTool(id: string, executions: unknown[]) {
  return createTool({
    id,
    description: "Fails with a tool error",
    inputSchema: z.object({ collectionId: z.string() }),
    execute: async (input) => {
      executions.push(input);
      return {
        error: {
          code: "COLLECTION_NOT_FOUND",
          message: "No collection with that ID.",
        },
      };
    },
  });
}

/** A tool that fails by throwing. */
function throwingTool(id: string) {
  return createTool({
    id,
    description: "Throws",
    inputSchema: z.object({ url: z.string() }),
    execute: async () => {
      throw new Error("fetch failed: 503");
    },
  });
}

/** Output of the tool result the model saw for a call. */
const toolOutputIn = (prompt: Prompt, toolCallId: string) =>
  prompt
    .flatMap((m) => (m.role === "tool" ? m.content : []))
    .find((p) => p.type === "tool-result" && p.toolCallId === toolCallId);

async function run(calls: Call[], tools: Record<string, unknown>) {
  const model = scriptedModel(calls);
  const agent = new Agent({
    id: "test-agent",
    name: "Test Agent",
    instructions: "test",
    model,
    tools: tools as never,
    inputProcessors: [new RepeatFailureGuardProcessor()],
  });
  await agent.generate("go", { maxSteps: 30 });
  return model.doGenerateCalls.map((c) => c.prompt);
}

const systemText = (prompt: Prompt) =>
  prompt
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");

const repeat = (n: number, call: Call) => Array.from({ length: n }, () => call);

const WARNING = /failed twice/i;
const FINAL = /failed 3 times/i;
const STREAK = /times in a row/i;

describe("RepeatFailureGuardProcessor", () => {
  it("warns after the second identical failure and sends the final message after the third", async () => {
    const executions: unknown[] = [];
    const call = { toolName: "getItems", input: { collectionId: "c-1" } };
    const prompts = await run(repeat(3, call), {
      getItems: failingTool("getItems", executions),
    });

    // Prompt i is sent after i tool calls have run.
    expect(systemText(prompts[1]!)).not.toMatch(WARNING);
    expect(systemText(prompts[2]!)).toMatch(WARNING);
    expect(systemText(prompts[2]!)).toContain("getItems");
    expect(systemText(prompts[2]!)).toContain("c-1");
    expect(systemText(prompts[2]!)).not.toMatch(FINAL);
    expect(systemText(prompts[3]!)).toMatch(FINAL);
  });

  it("counts thrown tool errors as failures", async () => {
    const call = { toolName: "webFetch", input: { url: "https://x.test" } };
    const prompts = await run(repeat(3, call), {
      webFetch: throwingTool("webFetch"),
    });

    expect(systemText(prompts[2]!)).toMatch(WARNING);
    expect(systemText(prompts[2]!)).toContain("fetch failed: 503");
    expect(systemText(prompts[3]!)).toMatch(FINAL);
  });

  it("blocks the same input after the third failure but still runs other inputs", async () => {
    const executions: unknown[] = [];
    const same = { toolName: "getItems", input: { collectionId: "c-1" } };
    const other = { toolName: "getItems", input: { collectionId: "c-2" } };
    const prompts = await run([...repeat(4, same), other], {
      getItems: failingTool("getItems", executions),
    });

    // Calls 1-3 and 5 ran; the 4th (blocked) never reached the tool.
    expect(executions).toEqual([
      { collectionId: "c-1" },
      { collectionId: "c-1" },
      { collectionId: "c-1" },
      { collectionId: "c-2" },
    ]);
    expect(JSON.stringify(toolOutputIn(prompts[4]!, "call-4"))).toContain(
      "REPEATED_FAILURE",
    );
  });

  it("notes a long streak of the same tool, even when every call succeeds", async () => {
    const tool = createTool({
      id: "getItem",
      description: "Succeeds",
      inputSchema: z.object({ itemId: z.string() }),
      execute: async ({ itemId }) => ({ id: itemId }),
    });
    const calls = Array.from({ length: 10 }, (_, i) => ({
      toolName: "getItem",
      input: { itemId: `i-${i}` },
    }));
    const prompts = await run(calls, { getItem: tool });

    expect(systemText(prompts[9]!)).not.toMatch(STREAK);
    expect(systemText(prompts[10]!)).toMatch(STREAK);
    expect(systemText(prompts[10]!)).toContain("getItem");
    expect(systemText(prompts[10]!)).not.toMatch(WARNING);
  });

  it("starts the streak over when another tool is called", async () => {
    const tool = (id: string) =>
      createTool({
        id,
        description: "Succeeds",
        inputSchema: z.object({ n: z.number() }),
        execute: async () => ({ ok: true }),
      });
    const calls = [
      ...Array.from({ length: 6 }, (_, n) => ({ toolName: "a", input: { n } })),
      { toolName: "b", input: { n: 0 } },
      ...Array.from({ length: 6 }, (_, n) => ({ toolName: "a", input: { n } })),
    ];
    const prompts = await run(calls, { a: tool("a"), b: tool("b") });

    expect(prompts.some((p) => STREAK.test(systemText(p)))).toBe(false);
  });

  it("treats argument order as the same call", async () => {
    const executions: unknown[] = [];
    const tool = createTool({
      id: "search",
      description: "Fails",
      inputSchema: z.object({ q: z.string(), limit: z.number() }),
      execute: async (input) => {
        executions.push(input);
        return { error: { code: "INVALID_INPUT", message: "bad" } };
      },
    });
    const prompts = await run(
      [
        { toolName: "search", input: { q: "a", limit: 5 } },
        { toolName: "search", input: { limit: 5, q: "a" } },
      ],
      { search: tool },
    );

    expect(systemText(prompts[2]!)).toMatch(WARNING);
  });
});
