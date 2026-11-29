import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import type { HonoBindings, HonoVariables } from "@mastra/hono";
import { handleChatStream } from "@mastra/ai-sdk";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { TRPCError } from "@trpc/server";
import { createUIMessageStreamResponse, type UIMessage } from "ai";
import { z } from "zod";
import { auth } from "~/lib/auth";
import { setLogUserId } from "~/lib/log-context";
import { AI_PROVIDERS, SUPPORTED_MODELS } from "~/constants/models";
import { aiKeyService } from "~/services/ai-key.service";
import { threadService } from "~/services/thread.service";

type ChatApp = Hono<{ Bindings: HonoBindings; Variables: HonoVariables }>;

const DEX_AGENT_ID = "dex-agent";

/**
 * A user message in the AI SDK v6 UI shape, as the web client sends it:
 * text parts only. The client's message ID is accepted but not stored.
 */
const chatMessageSchema = z.strictObject({
  id: z.string().max(255).optional(),
  role: z.literal("user"),
  parts: z
    .array(z.strictObject({ type: z.literal("text"), text: z.string() }))
    .min(1),
});

/** The complete request body `/chat` accepts. */
export const chatRequestSchema = z.strictObject({
  messages: z.array(chatMessageSchema).min(1),
  threadId: z.string().min(1).max(255),
  provider: z.enum(AI_PROVIDERS),
  model: z.string().min(1),
});

/**
 * Mounts `POST /chat`: streams the Dex agent's reply in the AI SDK v6 UI
 * message format. The acting user, memory resource, thread and model all
 * come from the session and the validated body; the agent call is built
 * here rather than from the request body.
 */
export function mountChat(app: ChatApp) {
  app.post("/chat", async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Unauthorized" }, 401);
    const { user } = session;
    setLogUserId(user.id);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: "Request body must be valid JSON" }, 400);
    }
    const parsed = chatRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid request body", issues: parsed.error.issues },
        400,
      );
    }
    const { messages, threadId, provider, model } = parsed.data;

    const supported = SUPPORTED_MODELS.some(
      (m) => m.provider === provider && m.id === model,
    );
    if (!supported) return c.json({ error: "Unsupported model" }, 400);

    if (!(await aiKeyService.hasKey(user.id, provider))) {
      return c.json(
        { error: `No API key stored for provider "${provider}"` },
        400,
      );
    }

    try {
      await threadService.openOrCreate(user.id, threadId);
    } catch (error) {
      if (
        error instanceof TRPCError &&
        (error.code === "NOT_FOUND" || error.code === "UNAUTHORIZED")
      ) {
        return c.json({ error: "Thread not found" }, 404);
      }
      throw error;
    }

    const requestContext = new RequestContext();
    requestContext.set("userId", user.id);
    requestContext.set("userName", user.name);
    requestContext.set("userContext", user);
    requestContext.set("provider", provider);
    requestContext.set("model", model);
    requestContext.set(MASTRA_RESOURCE_ID_KEY, user.id);
    requestContext.set(MASTRA_THREAD_ID_KEY, threadId);

    c.get("logger").debug({ provider, model }, "chat request");

    const stream = await handleChatStream({
      mastra: c.get("mastra"),
      agentId: DEX_AGENT_ID,
      version: "v6",
      params: {
        // Stored messages always get server-generated IDs.
        messages: messages.map((m) => ({
          ...m,
          id: randomUUID(),
        })) as UIMessage[],
        memory: { thread: threadId, resource: user.id },
        requestContext,
        abortSignal: c.req.raw.signal,
      },
      sendReasoning: true,
      sendSources: true,
      sendStart: true,
      sendFinish: true,
    });
    return createUIMessageStreamResponse({ stream });
  });
}
