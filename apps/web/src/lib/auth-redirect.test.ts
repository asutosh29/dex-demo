import { beforeEach, describe, expect, it } from "vitest";
import {
  clearReturnTo,
  peekReturnTo,
  resolvePostLoginDestination,
  sanitizeReturnTo,
  saveReturnTo,
} from "./auth-redirect";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("sanitizeReturnTo", () => {
  it("preserves safe relative paths including /share query params", () => {
    expect(
      sanitizeReturnTo("/share?url=https%3A%2F%2Fexample.com&title=Hello"),
    ).toBe("/share?url=https%3A%2F%2Fexample.com&title=Hello");
    expect(sanitizeReturnTo("/gallery/col-123?sub=sub-1&item=item-9")).toBe(
      "/gallery/col-123?sub=sub-1&item=item-9",
    );
    expect(sanitizeReturnTo("/dashboard")).toBe("/dashboard");
  });

  it("rejects open-redirect payloads and login loop paths", () => {
    expect(sanitizeReturnTo("//evil.com/phish")).toBeNull();
    expect(sanitizeReturnTo("https://evil.com/share")).toBeNull();
    expect(sanitizeReturnTo("http://evil.com")).toBeNull();
    expect(sanitizeReturnTo("/\\evil.com")).toBeNull();
    expect(sanitizeReturnTo("javascript:alert(1)")).toBeNull();
    expect(sanitizeReturnTo("/")).toBeNull();
    expect(sanitizeReturnTo("/login")).toBeNull();
    expect(sanitizeReturnTo("")).toBeNull();
    expect(sanitizeReturnTo(null)).toBeNull();
    expect(sanitizeReturnTo(undefined)).toBeNull();
  });
});

describe("returnTo storage helpers", () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
  });

  it("saves, peeks, and clears a sanitized returnTo path", () => {
    saveReturnTo("/share?url=https%3A%2F%2Fdex.app", storage);
    expect(peekReturnTo(storage)).toBe("/share?url=https%3A%2F%2Fdex.app");

    clearReturnTo(storage);
    expect(peekReturnTo(storage)).toBeNull();
  });

  it("does not store unsafe URLs", () => {
    saveReturnTo("https://evil.com", storage);
    expect(peekReturnTo(storage)).toBeNull();
  });

  it("resolves post-login destination preferring query param, then storage, then /dashboard", () => {
    saveReturnTo("/gallery/saved", storage);

    expect(
      resolvePostLoginDestination("/share?url=https%3A%2F%2Fa.com", storage),
    ).toBe("/share?url=https%3A%2F%2Fa.com");
    expect(resolvePostLoginDestination("//evil.com", storage)).toBe(
      "/gallery/saved",
    );
    expect(resolvePostLoginDestination(null, storage)).toBe("/gallery/saved");

    clearReturnTo(storage);
    expect(resolvePostLoginDestination(null, storage)).toBe("/dashboard");
  });
});
