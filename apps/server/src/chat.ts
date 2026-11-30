import type { Hono } from "hono";
import type { HonoBindings, HonoVariables } from "@mastra/hono";
import { handleChatStream } from "@mastra/ai-sdk";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { createUIMessageStreamResponse, type UIMessage } from "ai";
import { z } from "zod";
import { auth } from "~/lib/auth";
import { setLogUserId } from "~/lib/log-context";
import { chatService } from "~/services/chat.service";
import { invalidInput, isDomainError, unauthorized } from "~/services/errors";
import {
  INTERNAL_ERROR_MESSAGE,
  logBoundaryError,
} from "~/lib/error-reporting";
import type { Logger } from "pino";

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
  // Checked against the catalogue by the chat service (MODEL_UNSUPPORTED).
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(255),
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
    if (!session) throw unauthorized();
    const { user } = session;
    setLogUserId(user.id);

    const raw: unknown = await c.req.json().catch(() => {
      throw invalidInput("Request body must be valid JSON");
    });
    const parsed = chatRequestSchema.safeParse(raw);
    if (!parsed.success) throw invalidInput("Invalid request body");
    const {
      messages,
      threadId,
      provider: requestedProvider,
      model,
    } = parsed.data;

    // Setup failures are domain errors, answered by `app.onError`.
    const provider = await chatService.prepare(user.id, {
      threadId,
      provider: requestedProvider,
      model,
    });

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
        messages: chatService.withServerIds(messages) as UIMessage[],
        memory: { thread: threadId, resource: user.id },
        requestContext,
        abortSignal: c.req.raw.signal,
      },
      sendReasoning: true,
      sendSources: true,
      sendStart: true,
      sendFinish: true,
      onError: streamErrorText(c.get("logger")),
    });
    return createUIMessageStreamResponse({ stream });
  });
}

/**
 * Serializes a failure after streaming has started into the stream's error
 * part: `errorText` is the JSON `{ error: { code, message, details? } }`,
 * the same body a setup failure is answered with, so clients read both the
 * same way. Anything that isn't a domain error is sent as a generic
 * INTERNAL_SERVER_ERROR with no internals.
 */
function streamErrorText(logger: Logger) {
  return (error: unknown): string => {
    if (isDomainError(error)) {
      logBoundaryError(logger, error);
      const { code, message, details } = error;
      return JSON.stringify({ error: { code, message, details } });
    }
    // The agent has already logged the error itself at `error`.
    logger.debug("chat stream failed");
    return JSON.stringify({
      error: { code: "INTERNAL_SERVER_ERROR", message: INTERNAL_ERROR_MESSAGE },
    });
  };
}
