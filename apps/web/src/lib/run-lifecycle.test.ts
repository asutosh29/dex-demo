import { describe, expect, it } from "vitest";
import { runLifecycleView } from "./run-lifecycle";

describe("runLifecycleView", () => {
  it("waiting for the first output: spinner/stop button and a thinking indicator", () => {
    expect(runLifecycleView({ status: "submitted", hasError: false })).toEqual({
      submitStatus: "submitted",
      inProgress: true,
      showThinking: true,
      showError: false,
      waitNotice: null,
    });
  });

  it("streaming: stop button, no thinking indicator", () => {
    expect(runLifecycleView({ status: "streaming", hasError: false })).toEqual({
      submitStatus: "streaming",
      inProgress: true,
      showThinking: false,
      showError: false,
      waitNotice: null,
    });
  });

  it("failed run: the send button comes back and the error with retry shows", () => {
    expect(runLifecycleView({ status: "error", hasError: true })).toEqual({
      submitStatus: "ready",
      inProgress: false,
      showThinking: false,
      showError: true,
      waitNotice: null,
    });
  });

  it("ready: normal send button, nothing else", () => {
    expect(runLifecycleView({ status: "ready", hasError: false })).toEqual({
      submitStatus: "ready",
      inProgress: false,
      showThinking: false,
      showError: false,
      waitNotice: null,
    });
  });

  it("hides a stale error while a new run is in progress", () => {
    expect(
      runLifecycleView({ status: "submitted", hasError: true }).showError,
    ).toBe(false);
    expect(
      runLifecycleView({ status: "streaming", hasError: true }).showError,
    ).toBe(false);
  });
});

describe("runLifecycleView during a provider wait", () => {
  const pause = {
    status: {
      kind: "rate_limit_wait" as const,
      seconds: 10,
      reason: "approaching_limit" as const,
    },
    receivedAt: 1_000,
  };

  it("shows the wait with the seconds left in place of the thinking indicator", () => {
    const view = runLifecycleView({
      status: "submitted",
      hasError: false,
      wait: pause,
      now: 4_000,
    });

    expect(view.waitNotice).toBe("Provider rate limit reached — waiting 7s…");
    expect(view.showThinking).toBe(false);
  });

  it("shows the wait between steps of a streaming run", () => {
    expect(
      runLifecycleView({
        status: "streaming",
        hasError: false,
        wait: pause,
        now: 1_000,
      }).waitNotice,
    ).toBe("Provider rate limit reached — waiting 10s…");
  });

  it("says a refused call is retried", () => {
    expect(
      runLifecycleView({
        status: "submitted",
        hasError: false,
        wait: {
          status: {
            kind: "rate_limit_wait",
            seconds: 2,
            reason: "rate_limited",
          },
          receivedAt: 1_000,
        },
        now: 1_500,
      }).waitNotice,
    ).toBe("Provider rate limit reached — retrying in 2s…");
  });

  it("never counts above the announced seconds (a clock read before the wait arrived)", () => {
    expect(
      runLifecycleView({
        status: "submitted",
        hasError: false,
        wait: pause,
        now: 800,
      }).waitNotice,
    ).toBe("Provider rate limit reached — waiting 10s…");
  });

  it("goes back to thinking once the wait is over", () => {
    const view = runLifecycleView({
      status: "submitted",
      hasError: false,
      wait: pause,
      now: 11_000,
    });

    expect(view.waitNotice).toBeNull();
    expect(view.showThinking).toBe(true);
  });

  it("drops the wait when the run has ended", () => {
    for (const status of ["ready", "error"] as const) {
      expect(
        runLifecycleView({ status, hasError: false, wait: pause, now: 2_000 })
          .waitNotice,
      ).toBeNull();
    }
  });
});
