import { describe, expect, it, vi } from "vitest";
import { createApp, type App } from "~/app";
import { userActor } from "~/services/dex/actor";
import { getCollectionItems } from "~/services/dex/get-collection-items";
import { createMcpApiKey, createSignedInUser } from "./helpers/auth";
import { shareCollection } from "./helpers/collections";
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

type Placement = {
  id: string;
  name: string;
  parent: { id: string; name: string } | null;
};
type PlacedItem = ToolItem & { placements: Placement[] };

const byId = <T extends { id: string }>(list: T[]) =>
  [...list].sort((a, b) => a.id.localeCompare(b.id));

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
      expect(body.collection.items[1]).toEqual({
        id: s.alphaItem.id,
        title: "quantum gardening",
        url: "https://example.com/quantum-gardening",
        tldr: "Summary of quantum gardening",
        tags: ["test"],
        placements: [{ id: s.alpha.id, name: "Alpha", parent: null }],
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

    it("returns a sub-collection's items for keys covering its root", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full, specific } = await keysFor(s.user.id, [s.alpha.id]);

      for (const key of [full, specific]) {
        const { isError, body } = await callMcpTool<{
          collection: { id: string; items: ToolItem[] };
        }>(app, key, "get_collection_items", { collectionId: s.alphaChild.id });

        expect(isError).toBe(false);
        expect(body.collection.id).toBe(s.alphaChild.id);
        expect(ids(body.collection.items)).toEqual([s.childItem.id]);
      }
    });

    it("returns a shared root's sub-collection items to a member's key", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const member = await createSignedInUser();
      await shareCollection(app, s.headers, member, s.alpha.id);
      const { key } = await createMcpApiKey(member.user.id, {
        mode: "collection_specific",
        collectionIds: [s.alpha.id],
      });

      const child = await callMcpTool<{
        collection: { role: string; items: ToolItem[] };
      }>(app, key, "get_collection_items", { collectionId: s.alphaChild.id });
      expect(child.isError).toBe(false);
      expect(child.body.collection.role).toBe("member");
      expect(ids(child.body.collection.items)).toEqual([s.childItem.id]);

      const byId = await callMcpTool<{ items: ToolItem[] }>(
        app,
        key,
        "get_items_by_id",
        {
          itemIds: [s.childItem, s.betaItem, s.foreignItem].map((i) => i.id),
        },
      );
      expect(ids(byId.body.items)).toEqual([s.childItem.id]);

      const beta = await callMcpTool(app, key, "get_collection_items", {
        collectionId: s.beta.id,
      });
      expect(beta.isError).toBe(true);
      expect(beta.body).toEqual({ error: DENIED, collectionId: s.beta.id });
    });

    it("denies a sub-collection whose root is outside a collection_specific key", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { specific } = await keysFor(s.user.id, [s.beta.id]);

      const { isError, body } = await callMcpTool(
        app,
        specific,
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

  describe("get_collection_items pagination", () => {
    type Page = {
      pagination: { hasMore: boolean; nextCursor: string | null };
      collection: { items: PlacedItem[] };
    };

    /**
     * Alpha gets items in itself and in two sub-collections; the oldest
     * item is then linked into the second sub-collection, so its latest add
     * makes it the newest. Newest first by latest add:
     * gardening (re-linked), sculpting (child 2), weaving (Alpha),
     * knitting (child).
     */
    async function seedPages(app: App) {
      const s = await seedUser(app);
      const alphaChild2 = await trpcMutation<Collection>(
        app,
        s.headers,
        "collections.create",
        { title: "Alpha second child", parentId: s.alpha.id },
      );
      const weaving = await trpcMutation<Item>(app, s.headers, "items.create", {
        url: "https://example.com/quantum-weaving",
        collectionId: s.alpha.id,
      });
      const sculpting = await trpcMutation<Item>(
        app,
        s.headers,
        "items.create",
        {
          url: "https://example.com/quantum-sculpting",
          collectionId: alphaChild2.id,
        },
      );
      await trpcMutation(app, s.headers, "collections.addItem", {
        collectionId: alphaChild2.id,
        itemId: s.alphaItem.id,
      });
      const { full } = await keysFor(s.user.id, []);
      return { ...s, alphaChild2, weaving, sculpting, key: full };
    }

    async function allPages(
      app: App,
      key: string,
      collectionId: string,
      limit: number,
    ) {
      const pages: Page[] = [];
      let cursor: string | undefined;
      do {
        const { isError, body } = await callMcpTool<Page>(
          app,
          key,
          "get_collection_items",
          { collectionId, limit, ...(cursor ? { cursor } : {}) },
        );
        expect(isError).toBe(false);
        pages.push(body);
        cursor = body.pagination.nextCursor ?? undefined;
      } while (cursor && pages.length < 20);
      return pages;
    }

    it("pages a root and its sub-collections as one newest-first list with no repeats", async () => {
      const app = await createApp();
      const s = await seedPages(app);

      const pages = await allPages(app, s.key, s.alpha.id, 1);

      const seen = pages.flatMap((p) => p.collection.items.map((i) => i.id));
      expect(seen).toEqual([
        s.alphaItem.id,
        s.sculpting.id,
        s.weaving.id,
        s.childItem.id,
      ]);
      expect(pages.map((p) => p.pagination.hasMore)).toEqual([
        true,
        true,
        true,
        false,
      ]);
      expect(pages.at(-1)!.pagination.nextCursor).toBeNull();

      // Same list with a larger page size.
      const two = await allPages(app, s.key, s.alpha.id, 3);
      expect(two.map((p) => p.collection.items.map((i) => i.id))).toEqual([
        [s.alphaItem.id, s.sculpting.id, s.weaving.id],
        [s.childItem.id],
      ]);

      // The item in several collections comes once, with all of them.
      const gardening = pages[0].collection.items[0];
      expect(byId(gardening.placements).map((p) => p.id)).toEqual(
        [s.alpha.id, s.alphaChild2.id].sort(),
      );
    });

    it("returns only a sub-collection's own items, newest first", async () => {
      const app = await createApp();
      const s = await seedPages(app);

      const pages = await allPages(app, s.key, s.alphaChild2.id, 1);

      expect(pages.flatMap((p) => p.collection.items.map((i) => i.id))).toEqual(
        [s.alphaItem.id, s.sculpting.id],
      );
    });

    it("rejects a cursor issued for another collection or made up", async () => {
      const app = await createApp();
      const s = await seedPages(app);
      const [first] = await allPages(app, s.key, s.alpha.id, 1);
      const alphaCursor = first.pagination.nextCursor!;
      const forged = Buffer.from(
        JSON.stringify({
          collectionId: s.beta.id,
          sortKey: "yesterday",
          itemId: s.betaItem.id,
        }),
      ).toString("base64url");

      for (const [collectionId, cursor] of [
        [s.beta.id, alphaCursor],
        [s.alphaChild.id, alphaCursor],
        [s.alpha.id, "not-a-cursor"],
        [s.beta.id, forged],
      ]) {
        const { isError, text } = await callMcpTool(
          app,
          s.key,
          "get_collection_items",
          { collectionId, limit: 1, cursor },
        );
        expect(isError).toBe(true);
        expect(text).toMatch(/call again without a cursor/i);
      }

      // The tool result carries only the message until the shared tool
      // error wrapper (#31) maps codes; the operation throws INVALID_INPUT.
      await expect(
        getCollectionItems(userActor(s.user.id), {
          collectionId: s.beta.id,
          cursor: alphaCursor,
        }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    });
  });

  describe("get_items_by_id", () => {
    it("returns items in the key's roots and their sub-collections, never others", async () => {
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
      expect(ids(fullRes.body.items)).toEqual(
        ids([s.alphaItem, s.childItem, s.betaItem]),
      );
      expect(fullRes.body.resultCount).toBe(3);
      expect(fullRes.body.items.find((i) => i.id === s.childItem.id)).toEqual({
        id: s.childItem.id,
        title: "quantum knitting",
        url: "https://example.com/quantum-knitting",
        tldr: "Summary of quantum knitting",
        tags: ["test"],
        placements: [
          {
            id: s.alphaChild.id,
            name: "Alpha child",
            parent: { id: s.alpha.id, name: "Alpha" },
          },
        ],
      });
      expect(fullRes.body.items.find((i) => i.id === s.alphaItem.id)).toEqual({
        id: s.alphaItem.id,
        title: "quantum gardening",
        url: "https://example.com/quantum-gardening",
        tldr: "Summary of quantum gardening",
        tags: ["test"],
        placements: [{ id: s.alpha.id, name: "Alpha", parent: null }],
      });

      const specificRes = await callMcpTool<{ items: ToolItem[] }>(
        app,
        specific,
        "get_items_by_id",
        { itemIds: all },
      );
      expect(ids(specificRes.body.items)).toEqual(
        ids([s.alphaItem, s.childItem]),
      );
    });
  });

  describe("item placements", () => {
    /**
     * `multi` sits in Alpha, both of Alpha's sub-collections and Beta; a
     * member of Alpha also links it into their own private root, which the
     * owner must never see in `placements`.
     */
    async function seedPlacements(app: App) {
      const s = await seedUser(app);
      const alphaChild2 = await trpcMutation<Collection>(
        app,
        s.headers,
        "collections.create",
        { title: "Alpha second child", parentId: s.alpha.id },
      );
      const multi = await trpcMutation<Item>(app, s.headers, "items.create", {
        url: "https://example.com/quantum-juggling",
        collectionId: s.alpha.id,
      });
      for (const collectionId of [s.alphaChild.id, alphaChild2.id, s.beta.id]) {
        await trpcMutation(app, s.headers, "collections.addItem", {
          collectionId,
          itemId: multi.id,
        });
      }
      const member = await createSignedInUser();
      await shareCollection(app, s.headers, member, s.alpha.id);
      const memberRoot = await trpcMutation<Collection>(
        app,
        member.headers,
        "collections.create",
        { title: "Member's" },
      );
      await trpcMutation(app, member.headers, "collections.addItem", {
        collectionId: memberRoot.id,
        itemId: multi.id,
      });
      return { ...s, alphaChild2, multi, member, memberRoot };
    }

    it("lists every visible collection holding an item, with its parent", async () => {
      const app = await createApp();
      const s = await seedPlacements(app);
      const { full, specific } = await keysFor(s.user.id, [s.alpha.id]);
      const alpha = { id: s.alpha.id, name: "Alpha" };
      const inAlpha = { id: s.alpha.id, name: "Alpha", parent: null };
      const inChild = {
        id: s.alphaChild.id,
        name: "Alpha child",
        parent: alpha,
      };
      const inChild2 = {
        id: s.alphaChild2.id,
        name: "Alpha second child",
        parent: alpha,
      };
      const inBeta = { id: s.beta.id, name: "Beta", parent: null };

      const fullRes = await callMcpTool<{ items: PlacedItem[] }>(
        app,
        full,
        "get_items_by_id",
        { itemIds: [s.multi.id, s.alphaItem.id, s.childItem.id] },
      );
      expect(fullRes.isError).toBe(false);
      const placementsOf = (items: PlacedItem[], id: string) =>
        byId(items.find((i) => i.id === id)!.placements);
      expect(placementsOf(fullRes.body.items, s.multi.id)).toEqual(
        byId([inAlpha, inChild, inChild2, inBeta]),
      );
      expect(placementsOf(fullRes.body.items, s.alphaItem.id)).toEqual([
        inAlpha,
      ]);
      expect(placementsOf(fullRes.body.items, s.childItem.id)).toEqual([
        inChild,
      ]);

      // A key scoped to Alpha never reveals Beta.
      const specificRes = await callMcpTool<{ items: PlacedItem[] }>(
        app,
        specific,
        "get_items_by_id",
        { itemIds: [s.multi.id] },
      );
      expect(placementsOf(specificRes.body.items, s.multi.id)).toEqual(
        byId([inAlpha, inChild, inChild2]),
      );

      // The member sees the shared root's placements and their own root,
      // never the owner's unshared Beta.
      const { key: memberKey } = await createMcpApiKey(s.member.user.id, {
        mode: "full_access",
      });
      const memberRes = await callMcpTool<{ items: PlacedItem[] }>(
        app,
        memberKey,
        "get_items_by_id",
        { itemIds: [s.multi.id] },
      );
      expect(placementsOf(memberRes.body.items, s.multi.id)).toEqual(
        byId([
          inAlpha,
          inChild,
          inChild2,
          { id: s.memberRoot.id, name: "Member's", parent: null },
        ]),
      );
    });

    it("reports the IDs get_items_by_id couldn't return in notFound", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { specific } = await keysFor(s.user.id, [s.alpha.id]);
      const unknown = "00000000-0000-7000-8000-000000000000";

      const { isError, body } = await callMcpTool<{
        resultCount: number;
        items: PlacedItem[];
        notFound: string[];
      }>(app, specific, "get_items_by_id", {
        itemIds: [s.childItem.id, s.betaItem.id, s.foreignItem.id, unknown],
      });

      expect(isError).toBe(false);
      expect(ids(body.items)).toEqual([s.childItem.id]);
      expect(body.resultCount).toBe(1);
      expect(body.notFound).toEqual([s.betaItem.id, s.foreignItem.id, unknown]);
    });

    it("gives search results the same shape", async () => {
      const app = await createApp();
      const s = await seedPlacements(app);
      const { specific } = await keysFor(s.user.id, [s.alpha.id]);

      const { body } = await callMcpTool<{ items: PlacedItem[] }>(
        app,
        specific,
        "search_items",
        { query: "juggling" },
      );

      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({
        id: s.multi.id,
        title: "quantum juggling",
        url: "https://example.com/quantum-juggling",
        tldr: "Summary of quantum juggling",
        tags: ["test"],
      });
      expect(byId(body.items[0].placements).map((p) => p.id)).toEqual(
        [s.alpha.id, s.alphaChild.id, s.alphaChild2.id].sort(),
      );
    });
  });

  describe("search_items pagination", () => {
    type SearchPage = {
      resultCount: number;
      items: PlacedItem[];
      pagination: { hasMore: boolean; nextCursor: string | null };
    };

    it("pages through every match with limit and cursor, with no repeats", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, []);

      const seen: string[] = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const { isError, body } = await callMcpTool<SearchPage>(
          app,
          full,
          "search_items",
          { query: "quantum", limit: 1, ...(cursor ? { cursor } : {}) },
        );
        expect(isError).toBe(false);
        expect(body.resultCount).toBe(body.items.length);
        seen.push(...body.items.map((i) => i.id));
        cursor = body.pagination.nextCursor ?? undefined;
        expect(body.pagination.hasMore).toBe(cursor !== undefined);
        pages++;
      } while (cursor && pages < 10);

      expect(pages).toBe(3);
      expect([...seen].sort()).toEqual(
        ids([s.alphaItem, s.childItem, s.betaItem]),
      );
    });

    it("rejects a cursor issued for another query", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const { full } = await keysFor(s.user.id, []);
      const first = await callMcpTool<SearchPage>(app, full, "search_items", {
        query: "quantum",
        limit: 1,
      });

      const { isError, text } = await callMcpTool(app, full, "search_items", {
        query: "baking",
        limit: 1,
        cursor: first.body.pagination.nextCursor,
      });

      expect(isError).toBe(true);
      expect(text).toMatch(/call again without a cursor/i);
    });
  });

  describe("search_items", () => {
    it("searches the key's roots and their sub-collections, never others", async () => {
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
      expect(ids(fullRes.body.items)).toEqual(
        ids([s.alphaItem, s.childItem, s.betaItem]),
      );
      expect(fullRes.body.resultCount).toBe(3);
      expect(fullRes.body.items.find((i) => i.id === s.betaItem.id)).toEqual({
        id: s.betaItem.id,
        title: "quantum baking",
        url: "https://example.com/quantum-baking",
        tldr: "Summary of quantum baking",
        tags: ["test"],
        placements: [{ id: s.beta.id, name: "Beta", parent: null }],
      });

      const specificRes = await callMcpTool<{ items: ToolItem[] }>(
        app,
        specific,
        "search_items",
        { query: "quantum" },
      );
      expect(ids(specificRes.body.items)).toEqual(
        ids([s.alphaItem, s.childItem]),
      );
    });

    it("finds items other members added to a shared root and its sub-collections", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const member = await createSignedInUser();
      await shareCollection(app, s.headers, member, s.alpha.id);
      const memberRootItem = await trpcMutation<Item>(
        app,
        member.headers,
        "items.create",
        {
          url: "https://example.com/quantum-weaving",
          collectionId: s.alpha.id,
        },
      );
      const memberChildItem = await trpcMutation<Item>(
        app,
        member.headers,
        "items.create",
        {
          url: "https://example.com/quantum-pottery",
          collectionId: s.alphaChild.id,
        },
      );

      const owner = await keysFor(s.user.id, [s.alpha.id]);
      for (const key of [owner.full, owner.specific]) {
        const { isError, body } = await callMcpTool<{ items: ToolItem[] }>(
          app,
          key,
          "search_items",
          { query: "weaving OR pottery" },
        );
        expect(isError).toBe(false);
        expect(ids(body.items)).toEqual(ids([memberRootItem, memberChildItem]));
      }

      // The member sees the owner's items in the shared root and its
      // sub-collection, but not the owner's unshared root or a stranger's.
      const { key: memberKey } = await createMcpApiKey(member.user.id, {
        mode: "full_access",
      });
      const { body } = await callMcpTool<{ items: ToolItem[] }>(
        app,
        memberKey,
        "search_items",
        { query: "quantum" },
      );
      expect(ids(body.items)).toEqual(
        ids([s.alphaItem, s.childItem, memberRootItem, memberChildItem]),
      );
    });

    it("stops finding a shared root's items once the member leaves, even their own", async () => {
      const app = await createApp();
      const s = await seedUser(app);
      const member = await createSignedInUser();
      await shareCollection(app, s.headers, member, s.alpha.id);
      await trpcMutation(app, member.headers, "items.create", {
        url: "https://example.com/quantum-weaving",
        collectionId: s.alpha.id,
      });
      const { key } = await createMcpApiKey(member.user.id, {
        mode: "collection_specific",
        collectionIds: [s.alpha.id],
      });

      await trpcMutation(
        app,
        member.headers,
        "collectionAccess.leaveCollection",
        {
          collectionId: s.alpha.id,
        },
      );

      const { isError, body } = await callMcpTool<{ items: ToolItem[] }>(
        app,
        key,
        "search_items",
        { query: "quantum" },
      );
      expect(isError).toBe(false);
      expect(body.items).toEqual([]);

      const listed = await callMcpTool(app, key, "view_collections");
      expect(listed.body).toEqual({ collections: [] });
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
