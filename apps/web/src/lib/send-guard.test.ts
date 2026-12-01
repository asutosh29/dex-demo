import { describe, expect, it } from "vitest";
import { createSendGuard } from "./send-guard";

describe("createSendGuard", () => {
  it("lets a message through when no run is in progress", () => {
    const guard = createSendGuard();

    expect(guard.trySend({ inProgress: false })).toBe(true);
  });

  it("blocks sending while a run is submitted or streaming", () => {
    const guard = createSendGuard();

    expect(guard.trySend({ inProgress: true })).toBe(false);
  });

  it("blocks a second Enter before the chat status flips to submitted", () => {
    const guard = createSendGuard();

    expect(guard.trySend({ inProgress: false })).toBe(true);
    expect(guard.trySend({ inProgress: false })).toBe(false);
  });

  it("tells Enter it would be blocked without taking the send", () => {
    const guard = createSendGuard();

    expect(guard.blocks({ inProgress: true })).toBe(true);
    expect(guard.blocks({ inProgress: false })).toBe(false);
    expect(guard.trySend({ inProgress: false })).toBe(true);
    expect(guard.blocks({ inProgress: false })).toBe(true);
  });

  it("lets the next message through once the run has started and ended", () => {
    const guard = createSendGuard();
    guard.trySend({ inProgress: false });

    guard.statusChanged(); // ready -> submitted: the send was picked up
    expect(guard.trySend({ inProgress: true })).toBe(false);
    guard.statusChanged(); // -> ready
    expect(guard.trySend({ inProgress: false })).toBe(true);
  });
});
