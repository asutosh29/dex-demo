import type { ChatStatus } from "ai";

/** What the chat UI shows for the current run. */
export type RunLifecycleView = {
  /** Status for the submit button. A failed run shows the normal send button. */
  submitStatus: ChatStatus;
  /** A run is going: the button stops it, and retry is hidden. */
  inProgress: boolean;
  /** Waiting for the first output (includes the SDK's retry backoff). */
  showThinking: boolean;
  /** The last run failed: show its error and a "Try again" button. */
  showError: boolean;
};

/** Maps useChat's status to what the thread and prompt input show. */
export function runLifecycleView({
  status,
  hasError,
}: {
  status: ChatStatus;
  hasError: boolean;
}): RunLifecycleView {
  const inProgress = status === "submitted" || status === "streaming";
  return {
    submitStatus: status === "error" ? "ready" : status,
    inProgress,
    showThinking: status === "submitted",
    showError: hasError && !inProgress,
  };
}
