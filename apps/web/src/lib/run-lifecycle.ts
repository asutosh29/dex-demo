import type { ChatStatus } from "ai";
import type { RunStatus } from "@repo/server/run-status";

/** A provider wait the server announced, and when it arrived (ms). */
export type ProviderWait = { status: RunStatus; receivedAt: number };

/** What the chat UI shows for the current run. */
export type RunLifecycleView = {
  /** Status for the submit button. A failed run shows the normal send button. */
  submitStatus: ChatStatus;
  /** A run is going: the button stops it, and retry is hidden. */
  inProgress: boolean;
  /** Waiting for the first output, with no provider wait to show. */
  showThinking: boolean;
  /** The last run failed: show its error and a "Try again" button. */
  showError: boolean;
  /** The provider is holding the run up: what to show, with seconds left. */
  waitNotice: string | null;
};

/** Maps useChat's status (and any provider wait) to what the thread and prompt input show. */
export function runLifecycleView({
  status,
  hasError,
  wait,
  now = Date.now(),
}: {
  status: ChatStatus;
  hasError: boolean;
  wait?: ProviderWait | null;
  now?: number;
}): RunLifecycleView {
  const inProgress = status === "submitted" || status === "streaming";
  const waitNotice = inProgress && wait ? waitText(wait, now) : null;
  return {
    submitStatus: status === "error" ? "ready" : status,
    inProgress,
    showThinking: status === "submitted" && !waitNotice,
    showError: hasError && !inProgress,
    waitNotice,
  };
}

function waitText({ status, receivedAt }: ProviderWait, now: number) {
  const elapsed = Math.max(0, now - receivedAt) / 1000;
  const left = Math.ceil(status.seconds - elapsed);
  if (left <= 0) return null;
  return status.reason === "rate_limited"
    ? `Provider rate limit reached — retrying in ${left}s…`
    : `Provider rate limit reached — waiting ${left}s…`;
}
