import { describe, expect, it } from "vitest";
import { InMemoryLruCache } from "./key-value-cache";
import { InMemoryVectorStore } from "../search/vector-index.service";

describe("InMemoryLruCache", () => {
  it("evicts the least-recently-used entry when maxEntries is exceeded", () => {
    const cache = new InMemoryLruCache<string>({
      maxEntries: 2,
      defaultTtlMs: 60_000,
    });
    cache.set("a", "1");
    cache.set("b", "2");
    // Touch "a" so "b" becomes least recently used
    expect(cache.get("a")).toBe("1");
    cache.set("c", "3");

    expect(cache.size).toBe(2);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe("1");
    expect(cache.get("c")).toBe("3");
  });

  it("expires entries past their TTL and preserves cached null values", () => {
    let now = 1_000;
    const cache = new InMemoryLruCache<string | null>({
      maxEntries: 10,
      defaultTtlMs: 500,
      now: () => now,
    });

    cache.set("empty", null);
    expect(cache.get("empty")).toBeNull();

    now = 1_501;
    expect(cache.get("empty")).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});

describe("InMemoryVectorStore", () => {
  it("prunes deleted item IDs on replaceAll and evicts immediately on delete", () => {
    const store = new InMemoryVectorStore();
    store.upsertText("item-1", [1, 0]);
    store.upsertText("item-2", [0, 1]);
    expect(store.size).toBe(2);

    // Reload snapshot without item-1 -> item-1 must be pruned
    store.replaceAll(
      new Map([["item-2", Float32Array.from([0, 1])]]),
      new Map(),
    );
    expect(store.size).toBe(1);

    const res = store.search([1, 0], {
      allowedIds: new Set(["item-1", "item-2"]),
      limit: 5,
      minTextScore: 0.1,
      minImageScore: 0.1,
    });
    expect(res.textHits.map((h) => h.itemId)).toEqual([]);

    store.delete("item-2");
    expect(store.size).toBe(0);
  });
});
