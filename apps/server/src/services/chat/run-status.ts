/**
 * Transient run status for the chat stream: what the run is waiting on when
 * the model provider holds it up. Sent as a `data-run-status` UI data part
 * with `transient: true`, so the client shows it but never stores it in the
 * message. Imported by the web app for the part's type only.
 */

/** Why the run is waiting before its next model call. */
export type RunStatus = {
  kind: "rate_limit_wait";
  /** How long the wait lasts, in whole seconds. */
  seconds: number;
  /**
   * `approaching_limit`: Mastra pauses because the provider reported few
   * tokens left. `rate_limited`: the provider refused a call with 429 and
   * it is retried after the wait.
   */
  reason: "approaching_limit" | "rate_limited";
};

/** The UI stream part a {@link RunStatus} is sent as. */
export type RunStatusChunk = {
  type: "data-run-status";
  data: RunStatus;
  transient: true;
};

/**
 * Request context key for the run's `(status: RunStatus) => void` listener,
 * which the agent's model uses to report 429s that Mastra retries.
 */
export const RATE_LIMIT_WAIT_KEY = "onRateLimitWait";

/**
 * After a model step, Mastra's agent loop (@mastra/core 1.85, its own
 * `onStepFinish`) sleeps 10 seconds when the response's
 * `x-ratelimit-remaining-tokens` header is above 0 and below 2000. This is
 * the same check, run from the caller's `onStepFinish`, which Mastra awaits
 * just before that sleep.
 */
export function tokenLimitPause(
  headers: Record<string, string> | undefined,
): RunStatus | undefined {
  const remaining = parseInt(headers?.["x-ratelimit-remaining-tokens"] ?? "");
  if (Number.isNaN(remaining) || remaining <= 0 || remaining >= 2000) {
    return undefined;
  }
  return { kind: "rate_limit_wait", seconds: 10, reason: "approaching_limit" };
}

/**
 * One run's status channel: statuses notified while the run streams are
 * sent in its UI stream as soon as they happen. Statuses notified before
 * the stream is merged are held until then; after it ends they are dropped.
 */
export function createRunStatusChannel() {
  const held: RunStatusChunk[] = [];
  let send: ((chunk: RunStatusChunk) => void) | undefined;

  return {
    notify(status: RunStatus): void {
      const chunk: RunStatusChunk = {
        type: "data-run-status",
        data: status,
        transient: true,
      };
      if (send) send(chunk);
      else held.push(chunk);
    },

    /** Passes `stream` through, adding the run's status parts. */
    merge<T>(stream: ReadableStream<T>): ReadableStream<T | RunStatusChunk> {
      const reader = stream.getReader();
      return new ReadableStream<T | RunStatusChunk>({
        start(controller) {
          send = (chunk) => controller.enqueue(chunk);
          for (const chunk of held.splice(0)) send(chunk);
        },
        async pull(controller) {
          let next: Awaited<ReturnType<typeof reader.read>>;
          try {
            next = await reader.read();
          } catch (error) {
            send = undefined;
            throw error;
          }
          if (next.done) {
            send = undefined;
            controller.close();
            return;
          }
          controller.enqueue(next.value);
        },
        async cancel(reason) {
          send = undefined;
          await reader.cancel(reason);
        },
      });
    },
  };
}
