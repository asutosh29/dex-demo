import { describe, expect, it } from "vitest";
import { Agent } from "@mastra/core/agent";
import type { MastraDBMessage } from "@mastra/core/memory";
import { RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { Memory } from "@mastra/memory";
import { MockLanguageModelV3 } from "ai/test";
import type { AiProvider } from "~/constants/models";
import {
  StripReasoningProcessor,
  type StripReasoningLogger,
} from "./strip-reasoning";

const SECRET_THOUGHT = "private chain of thought 7f3a";
const RESOURCE_ID = "user-1";

type Prompt = MockLanguageModelV3["doGenerateCalls"][number]["prompt"];

function mockModel() {
  return new MockLanguageModelV3({
    doGenerate: {
      content: [{ type: "text", text: "ok" }],
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: {
          total: 1,
          noCache: 1,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    },
  });
}

function captureLogger() {
  const lines: unknown[][] = [];
  const logger: StripReasoningLogger = {
    debug: (...args) => void lines.push(args),
  };
  return { logger, lines };
}

/** A thread whose earlier assistant reply carries a reasoning part. */
async function seedThread(memory: Memory, threadId: string) {
  const now = new Date();
  await memory.saveThread({
    thread: {
      id: threadId,
      resourceId: RESOURCE_ID,
      title: "t",
      createdAt: now,
      updatedAt: now,
    },
  });
  const messages: MastraDBMessage[] = [
    {
      id: `${threadId}-u1`,
      role: "user",
      threadId,
      resourceId: RESOURCE_ID,
      createdAt: new Date(now.getTime() - 2000),
      content: { format: 2, parts: [{ type: "text", text: "first question" }] },
    },
    {
      id: `${threadId}-a1`,
      role: "assistant",
      threadId,
      resourceId: RESOURCE_ID,
      createdAt: new Date(now.getTime() - 1000),
      content: {
        format: 2,
        parts: [
          {
            type: "reasoning",
            reasoning: "",
            details: [{ type: "text", text: SECRET_THOUGHT }],
          },
          { type: "text", text: "first answer" },
        ],
      },
    },
  ];
  await memory.saveMessages({ messages });
}

const reasoningPartsIn = (prompt: Prompt) =>
  prompt.flatMap((m) =>
    m.role === "assistant"
      ? m.content.filter((p) => p.type === "reasoning")
      : [],
  );

async function runTurn(provider: AiProvider, modelId: string) {
  const threadId = `thread-${provider}-${modelId}`;
  const memory = new Memory({ storage: new InMemoryStore() });
  await seedThread(memory, threadId);

  const model = mockModel();
  const { logger, lines } = captureLogger();
  const agent = new Agent({
    id: "test-agent",
    name: "Test Agent",
    instructions: "test",
    model,
    memory,
    inputProcessors: [new StripReasoningProcessor({ logger })],
  });

  const requestContext = new RequestContext();
  requestContext.set("provider", provider);
  requestContext.set("model", modelId);
  await agent.generate("second question", {
    memory: { thread: threadId, resource: RESOURCE_ID },
    requestContext,
  });

  const prompt = model.doGenerateCalls[0]!.prompt;
  const { messages: stored } = await memory.recall({ threadId });
  return { prompt, stored, lines };
}

const storedReasoning = (stored: MastraDBMessage[]) =>
  stored.flatMap((m) =>
    (m.content.parts ?? []).filter((p) => p.type === "reasoning"),
  );

describe("StripReasoningProcessor", () => {
  it("sends no reasoning to a model without reasoning, keeping stored history", async () => {
    const { prompt, stored } = await runTurn(
      "groq",
      "groq/meta-llama/llama-4-scout-17b-16e-instruct",
    );

    expect(reasoningPartsIn(prompt)).toHaveLength(0);
    expect(JSON.stringify(prompt)).not.toContain(SECRET_THOUGHT);
    // The earlier answer is still sent, as plain text.
    expect(JSON.stringify(prompt)).toContain("first answer");
    expect(JSON.stringify(storedReasoning(stored))).toContain(SECRET_THOUGHT);
  });

  it("keeps reasoning for a reasoning model", async () => {
    const { prompt } = await runTurn("groq", "groq/openai/gpt-oss-120b");

    expect(JSON.stringify(reasoningPartsIn(prompt))).toContain(SECRET_THOUGHT);
  });

  it("keeps reasoning for an OpenRouter reasoning model", async () => {
    const { prompt } = await runTurn(
      "openrouter",
      "openrouter/moonshotai/kimi-k2-thinking",
    );

    expect(JSON.stringify(reasoningPartsIn(prompt))).toContain(SECRET_THOUGHT);
  });

  it("never logs reasoning text", async () => {
    const { lines } = await runTurn(
      "groq",
      "groq/meta-llama/llama-4-scout-17b-16e-instruct",
    );

    expect(lines.length).toBeGreaterThan(0);
    expect(JSON.stringify(lines)).not.toContain(SECRET_THOUGHT);
  });
});
