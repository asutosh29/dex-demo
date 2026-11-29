import { describe, expect, it, vi } from "vitest";
import { createApp, type App } from "~/app";
import { createMcpApiKey, createSignedInUser } from "./helpers/auth";
import { callMcpTool } from "./helpers/mcp";
import { trpcMutation, trpcQuery } from "./helpers/trpc";

vi.mock(
  "~/services/utils/ogp",
  async () => (await import("./helpers/enrichment")).ogpModule,
);
vi.mock(
  "~/services/utils/html-parser",
  async () => (await import("./helpers/enrichment")).htmlParserModule,
);
vi.mock(
  "~/services/agent/tag",
  async () => (await import("./helpers/enrichment")).tagModule,
);

type Collection = { id: string; title: string; parentId: string | null };
type Item = { id: string; title: string; url: string };
type ToolItem = {
  id: string;
  title: string;
  url: string;
  tldr: string;
  tags?: string[];
};

const DENIED = "Permission denied: You don't have access to this collection";

/**
 * A user who owns root collections "Alpha" (with sub-collection "Alpha
 * child") and "Beta", one item in each, plus a stranger's collection and
 * item the user can't see. Every item title contains "quantum".
 */
async function seedUser(app: App) {
  const { user, headers } = await createSignedInUser();
  const create = (title: string, parentId?: string) =>
    trpcMutation<Collection>(app, headers, "collections.create", {
      title,
      parentId,
    });
  const addItem = (h: Headers, slug: string, collectionId: string) =>
    trpcMutation<Item>(app, h, "items.create", {
      url: `https://example.com/${slug}`,
      collectionId,
    });

  const alpha = await create("Alpha");
  const alphaChild = await create("Alpha child", alpha.id);
  const beta = await create("Beta");
  const alphaItem = await addItem(headers, "quantum-gardening", alpha.id);
  const childItem = await addItem(headers, "quantum-knitting", alphaChild.id);
  const betaItem = await addItem(headers, "quantum-baking", beta.id);

  const stranger = await createSignedInUser();
  const foreign = await trpcMutation<Collection>(
    app,
    stranger.headers,
    "collections.create",
    { title: "Stranger's" },
  );
  const foreignItem = await addItem(
    stranger.headers,
    "quantum-stranger",
    foreign.id,
  );

  return {
    user,
    headers,
    alpha,
    alphaChild,
    beta,
    foreign,
    alphaItem,
    childItem,
    betaItem,
    foreignItem,
  };
}

async function keysFor(userId: string, grantedIds: string[]) {
  const full = await createMcpApiKey(userId, { mode: "full_access" });
  const specific = await createMcpApiKey(userId, {
    mode: "collection_specific",
    collectionIds: grantedIds,
  });
  return { full: full.key, specific: specific.key };
}

const ids = (items: { id: string }[]) => items.map((i) => i.id).sort();

describe("MCP Dex tools", () => {
  describe("view_collections", () => {
    it("lists every root and its sub-collections for a full_access key", async () => {
      const app = await createApp();
      const { user, alpha, alphaChild, beta } = await seedUser(app);
      const { key } = await createMcpApiKey(user.id, { mode: "full_access" });

      const { isError, body } = await callMcpTool<{
        collections: Collection[];
      }>(app, key, "view_collections");

      expect(isError).toBe(false);
      expect(body.collections).toHaveLength(3);
      expect(body.collections).toEqual(
        expect.arrayContaining([
          { id: alpha.id, title: "Alpha", parentId: null },
          { id: beta.id, title: "Beta", parentId: null },
          { id: alphaChild.id, title: "Alpha child", parentId: alpha.id },
        ]),
      );
    });

    it("lists only granted roots and their sub-collections for a collection_specific key", async () => {
      const app = await createApp();
      const { user, alpha, alphaChild } = await seedUser(app);
      const { key } = await createMcpApiKey(user.id, {
        mode: "collection_specific",
        collectionIds: [alpha.id],
      });

      const { isError, body } = await callMcpTool<{
        collections: Collection[];
      }>(app, key, "view_collections");

      expect(isError).toBe(false);
      expect(body.collections).toEqual([
        { id: alpha.id, title: "Alpha", parentId: null },
        { id: alphaChild.id, title: "Alpha child", parentId: alpha.id },
      ]);
    });

    it("lists nothing for a collection_specific key with no grants", async () => {
      const app = await createApp();
      const { user } = await seedUser(app);
      const { key } = await createMcpApiKey(user.id, {
        mode: "collection_specific",
      });

      const { body } = await callMcpTool(app, key, "view_collections");

      expect(body).toEqual({ collections: [] });
    });
  });

  describe("get_collection_items", () => {
    it("returns a root's items (including its sub-collections') for a full_access key", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, [s.alpha.id]);

      const { isError, body } = await callMcpTool<{
        success: boolean;
        pagination: { hasMore: boolean; nextCursor: string | null };
        collection: {
          id: string;
          title: string;
          role: string;
          resultCount: number;
          items: ToolItem[];
        };
      }>(app, full, "get_collection_items", { collectionId: s.alpha.id });

      expect(isError).toBe(false);
      expect(body.success).toBe(true);
      expect(body.pagination).toEqual({ hasMore: false, nextCursor: null });
      expect(body.collection).toMatchObject({
        id: s.alpha.id,
        title: "Alpha",
        role: "owner",
        resultCount: 2,
      });
      expect(ids(body.collection.items)).toEqual(
        ids([s.alphaItem, s.childItem]),
      );
      expect(body.collection.items[0]).toEqual({
        id: s.alphaItem.id,
        title: "quantum gardening",
        url: "https://example.com/quantum-gardening",
        tldr: "Summary of quantum gardening",
        tags: ["test"],
      });
    });

    it("paginates with limit and cursor", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      await trpcMutation(app, s.headers, "items.create", {
        url: "https://example.com/quantum-pottery",
        collectionId: s.beta.id,
      });
      const { full } = await keysFor(s.user.id, []);

      const first = await callMcpTool<{
        pagination: { hasMore: boolean; nextCursor: string | null };
        collection: { items: ToolItem[] };
      }>(app, full, "get_collection_items", {
        collectionId: s.beta.id,
        limit: 1,
      });
      expect(first.body.pagination.hasMore).toBe(true);
      expect(first.body.collection.items).toHaveLength(1);

      const second = await callMcpTool<{
        pagination: { hasMore: boolean };
        collection: { items: ToolItem[] };
      }>(app, full, "get_collection_items", {
        collectionId: s.beta.id,
        limit: 1,
        cursor: first.body.pagination.nextCursor,
      });
      expect(second.body.pagination.hasMore).toBe(false);
      expect(second.body.collection.items[0].id).not.toBe(
        first.body.collection.items[0].id,
      );
    });

    it("denies a sub-collection id even for a full_access key (current behaviour)", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, []);

      const { isError, body } = await callMcpTool(
        app,
        full,
        "get_collection_items",
        { collectionId: s.alphaChild.id },
      );

      expect(isError).toBe(true);
      expect(body).toEqual({ error: DENIED, collectionId: s.alphaChild.id });
    });

    it("denies collections outside the key's scope", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full, specific } = await keysFor(s.user.id, [s.alpha.id]);

      const foreign = await callMcpTool(app, full, "get_collection_items", {
        collectionId: s.foreign.id,
      });
      expect(foreign.isError).toBe(true);
      expect(foreign.body).toEqual({
        error: DENIED,
        collectionId: s.foreign.id,
      });

      const beta = await callMcpTool(app, specific, "get_collection_items", {
        collectionId: s.beta.id,
      });
      expect(beta.isError).toBe(true);
      expect(beta.body).toEqual({ error: DENIED, collectionId: s.beta.id });

      const alpha = await callMcpTool(app, specific, "get_collection_items", {
        collectionId: s.alpha.id,
      });
      expect(alpha.isError).toBe(false);
    });
  });

  describe("get_items_by_id", () => {
    it("returns only items in the key's root collections", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full, specific } = await keysFor(s.user.id, [s.alpha.id]);
      const all = [s.alphaItem, s.childItem, s.betaItem, s.foreignItem].map(
        (i) => i.id,
      );

      const fullRes = await callMcpTool<{
        success: boolean;
        resultCount: number;
        items: ToolItem[];
      }>(app, full, "get_items_by_id", { itemIds: all });
      expect(fullRes.isError).toBe(false);
      // Known gap: items in sub-collections are not found (fixed in phase 4).
      expect(ids(fullRes.body.items)).toEqual(ids([s.alphaItem, s.betaItem]));
      expect(fullRes.body.resultCount).toBe(2);
      expect(fullRes.body.items.find((i) => i.id === s.alphaItem.id)).toEqual({
        id: s.alphaItem.id,
        title: "quantum gardening",
        url: "https://example.com/quantum-gardening",
        tldr: "Summary of quantum gardening",
        tags: ["test"],
      });

      const specificRes = await callMcpTool<{ items: ToolItem[] }>(
        app,
        specific,
        "get_items_by_id",
        { itemIds: all },
      );
      expect(ids(specificRes.body.items)).toEqual([s.alphaItem.id]);
    });
  });

  describe("search_items", () => {
    it("searches only the key's root collections", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full, specific } = await keysFor(s.user.id, [s.alpha.id]);

      const fullRes = await callMcpTool<{
        query: string;
        resultCount: number;
        items: ToolItem[];
      }>(app, full, "search_items", { query: "quantum" });
      expect(fullRes.isError).toBe(false);
      expect(fullRes.body.query).toBe("quantum");
      // Sub-collection items fall outside the root-id scope today.
      expect(ids(fullRes.body.items)).toEqual(ids([s.alphaItem, s.betaItem]));
      expect(fullRes.body.resultCount).toBe(2);
      expect(fullRes.body.items.find((i) => i.id === s.betaItem.id)).toEqual({
        id: s.betaItem.id,
        title: "quantum baking",
        url: "https://example.com/quantum-baking",
        tldr: "Summary of quantum baking",
      });

      const specificRes = await callMcpTool<{ items: ToolItem[] }>(
        app,
        specific,
        "search_items",
        { query: "quantum" },
      );
      expect(ids(specificRes.body.items)).toEqual([s.alphaItem.id]);
    });
  });

  describe("add_item_to_collection", () => {
    it("adds to a root or sub-collection the full_access key's user belongs to", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, []);

      const { isError, body } = await callMcpTool<{
        success: boolean;
        item: ToolItem;
      }>(app, full, "add_item_to_collection", {
        collectionId: s.alpha.id,
        url: "example.com/quantum-sailing",
      });

      expect(isError).toBe(false);
      expect(body).toEqual({
        success: true,
        item: {
          id: expect.any(String),
          title: "quantum sailing",
          url: "https://example.com/quantum-sailing",
          tldr: "Summary of quantum sailing",
          tags: ["test"],
        },
      });
      const alpha = await trpcQuery<{ items: Item[] }>(
        app,
        s.headers,
        "collections.get",
        { id: s.alpha.id },
      );
      expect(alpha.items.map((i) => i.id)).toContain(body.item.id);

      const child = await callMcpTool(app, full, "add_item_to_collection", {
        collectionId: s.alphaChild.id,
        url: "https://example.com/quantum-rowing",
      });
      expect(child.isError).toBe(false);
    });

    it("lets a collection_specific key add to granted roots and their sub-collections only", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { specific } = await keysFor(s.user.id, [s.alpha.id]);

      const child = await callMcpTool(app, specific, "add_item_to_collection", {
        collectionId: s.alphaChild.id,
        url: "https://example.com/quantum-rowing",
      });
      expect(child.isError).toBe(false);

      const beta = await callMcpTool(app, specific, "add_item_to_collection", {
        collectionId: s.beta.id,
        url: "https://example.com/quantum-rowing",
      });
      expect(beta.isError).toBe(true);
      expect(beta.body).toEqual({ error: DENIED, collectionId: s.beta.id });
    });

    it("denies a stranger's collection and fails for an unknown one", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, []);

      const foreign = await callMcpTool(app, full, "add_item_to_collection", {
        collectionId: s.foreign.id,
        url: "https://example.com/quantum-rowing",
      });
      expect(foreign.isError).toBe(true);
      expect(foreign.body).toEqual({
        error: DENIED,
        collectionId: s.foreign.id,
      });

      const unknown = await callMcpTool(app, full, "add_item_to_collection", {
        collectionId: "00000000-0000-0000-0000-000000000000",
        url: "https://example.com/quantum-rowing",
      });
      expect(unknown.isError).toBe(true);
      expect(unknown.text).toMatch(/Collection not found/);
    });
  });

  describe("create_collection", () => {
    it("creates root and sub-collections for a full_access key", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, []);

      const root = await callMcpTool<{
        success: boolean;
        collection: Collection;
      }>(app, full, "create_collection", { title: "Gamma" });
      expect(root.isError).toBe(false);
      expect(root.body).toEqual({
        success: true,
        collection: { id: expect.any(String), title: "Gamma", parentId: null },
      });

      const child = await callMcpTool<{ collection: Collection }>(
        app,
        full,
        "create_collection",
        { title: "Alpha second child", parentId: s.alpha.id },
      );
      expect(child.isError).toBe(false);
      expect(child.body.collection).toMatchObject({
        title: "Alpha second child",
        parentId: s.alpha.id,
      });

      const listed = await trpcQuery<Collection[]>(
        app,
        s.headers,
        "collections.getUserCollections",
      );
      expect(listed.map((c) => c.id)).toContain(root.body.collection.id);
    });

    it("denies a parent the user doesn't belong to", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, []);

      const { isError, body } = await callMcpTool(
        app,
        full,
        "create_collection",
        { title: "Sneaky", parentId: s.foreign.id },
      );

      expect(isError).toBe(true);
      expect(body).toEqual({
        error:
          "Permission denied: You don't have access to the parent collection",
        parentId: s.foreign.id,
      });
    });

    it("denies a collection_specific key", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { specific } = await keysFor(s.user.id, [s.alpha.id]);

      const { isError, body } = await callMcpTool(
        app,
        specific,
        "create_collection",
        { title: "Gamma", parentId: s.alpha.id },
      );

      expect(isError).toBe(true);
      expect(body).toEqual({
        error:
          "Permission denied: You don't have permission to create collections",
      });
    });
  });
});
