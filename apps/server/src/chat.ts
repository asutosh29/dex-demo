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
import { fromProviderFailure } from "~/services/chat/errors";
import {
  createRunStatusChannel,
  RATE_LIMIT_WAIT_KEY,
  tokenLimitPause,
} from "~/services/chat/run-status";
import { freeAllowanceService } from "~/services/free-allowance.service";
import { FREE_WEB_UNLIMITED_KEY } from "~/mastra/tools/free-web-call";
import {
  errorBody,
  INTERNAL_SERVER_ERROR,
  invalidInput,
  isDomainError,
  unauthorized,
} from "~/services/errors";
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
export function mountChat(app: ChatApp): void {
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
    const { provider, freeTier, promptTaken, unlimitedWebCalls } =
      await chatService.prepare(user, {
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
    requestContext.set("freeTier", freeTier);
    requestContext.set(FREE_WEB_UNLIMITED_KEY, unlimitedWebCalls);
    requestContext.set(MASTRA_RESOURCE_ID_KEY, user.id);
    requestContext.set(MASTRA_THREAD_ID_KEY, threadId);
    // Provider waits are shown to the user while they happen: a 429 the
    // model's fetch sees, and Mastra's pause when tokens run low.
    const runStatus = createRunStatusChannel();
    requestContext.set(RATE_LIMIT_WAIT_KEY, runStatus.notify);

    c.get("logger").debug({ provider, model, freeTier }, "chat request");

    // A free prompt is given back when the run fails before any output.
    const refund = promptTaken
      ? once(() => freeAllowanceService.refundPrompt(user.id))
      : undefined;

    const stream = await handleChatStream({
      mastra: c.get("mastra"),
      agentId: DEX_AGENT_ID,
      version: "v6",
      params: {
        messages: chatService.withServerIds(messages) as UIMessage[],
        memory: { thread: threadId, resource: user.id },
        requestContext,
        abortSignal: c.req.raw.signal,
        onStepFinish: (step) => {
          const pause = tokenLimitPause(step.response?.headers);
          if (pause) runStatus.notify(pause);
        },
      },
      sendReasoning: true,
      sendSources: true,
      sendStart: true,
      sendFinish: true,
      onError: streamErrorText(c.get("logger")),
    }).catch(async (error: unknown) => {
      await refund?.();
      throw error;
    });
    return createUIMessageStreamResponse({
      stream: runStatus.merge(
        refund ? onFailureBeforeOutput(stream, refund) : stream,
      ),
    });
  });
}

/**
 * Serializes a failure after streaming has started into the stream's error
 * part: `errorText` is the JSON `{ error: { code, message, details? } }`,
 * the same body a setup failure is answered with, so clients read both the
 * same way. A failed model call is sent as PROVIDER_RATE_LIMITED (a 429) or
 * PROVIDER_ERROR with a safe message, never the provider's own. Anything
 * else is sent as a generic INTERNAL_SERVER_ERROR with no internals.
 */
function streamErrorText(logger: Logger) {
  return (error: unknown): string => {
    if (isDomainError(error)) {
      logBoundaryError(logger, error);
      const { code, message, details } = error;
      return JSON.stringify(errorBody(code, message, details));
    }
    // The agent has already logged the error itself at `error`.
    const providerFailure = fromProviderFailure(error);
    if (providerFailure) {
      const { code, message } = providerFailure;
      logger.debug({ code }, "chat stream failed");
      return JSON.stringify(errorBody(code, message));
    }
    logger.debug("chat stream failed");
    return JSON.stringify(
      errorBody(INTERNAL_SERVER_ERROR, INTERNAL_ERROR_MESSAGE),
    );
  };
}

/** Chunks that carry no model output: stream framing and the error itself. */
const NON_OUTPUT_CHUNKS = new Set([
  "start",
  "start-step",
  "finish-step",
  "finish",
  "message-metadata",
  "error",
]);

/**
 * Passes `stream` through unchanged, calling `onFailure` when the run ends
 * badly before the model produced any output: an error chunk, the stream
 * itself erroring, or the stream being cancelled (e.g. the client went
 * away). `onFailure` must be idempotent; several of these can happen.
 */
function onFailureBeforeOutput<T extends { type: string }>(
  stream: ReadableStream<T>,
  onFailure: () => Promise<void>,
): ReadableStream<T> {
  const reader = stream.getReader();
  let sawOutput = false;
  const failed = async () => {
    if (!sawOutput) await onFailure();
  };
  return new ReadableStream<T>({
    async pull(controller) {
      let next: Awaited<ReturnType<typeof reader.read>>;
      try {
        next = await reader.read();
      } catch (error) {
        await failed();
        controller.error(error);
        return;
      }
      if (next.done) {
        controller.close();
        return;
      }
      const chunk = next.value;
      if (chunk.type === "error") await failed();
      else if (!NON_OUTPUT_CHUNKS.has(chunk.type)) sawOutput = true;
      controller.enqueue(chunk);
    },
    async cancel(reason) {
      await failed();
      await reader.cancel(reason);
    },
  });
}

/** Wraps `fn` so it runs at most once; later calls are no-ops. */
function once(fn: () => Promise<void>): () => Promise<void> {
  let called = false;
  return async () => {
    if (called) return;
    called = true;
    await fn();
  };
}
