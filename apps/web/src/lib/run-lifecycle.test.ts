import { describe, expect, it } from "vitest";
import { runLifecycleView } from "./run-lifecycle";

describe("runLifecycleView", () => {
  it("waiting for the first output: spinner/stop button and a thinking indicator", () => {
    expect(runLifecycleView({ status: "submitted", hasError: false })).toEqual({
      submitStatus: "submitted",
      inProgress: true,
      showThinking: true,
      showError: false,
    });
  });

  it("streaming: stop button, no thinking indicator", () => {
    expect(runLifecycleView({ status: "streaming", hasError: false })).toEqual({
      submitStatus: "streaming",
      inProgress: true,
      showThinking: false,
      showError: false,
    });
  });

  it("failed run: the send button comes back and the error with retry shows", () => {
    expect(runLifecycleView({ status: "error", hasError: true })).toEqual({
      submitStatus: "ready",
      inProgress: false,
      showThinking: false,
      showError: true,
    });
  });

  it("ready: normal send button, nothing else", () => {
    expect(runLifecycleView({ status: "ready", hasError: false })).toEqual({
      submitStatus: "ready",
      inProgress: false,
      showThinking: false,
      showError: false,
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
