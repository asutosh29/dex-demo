import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp, type App } from "~/app";
import { sendChat, signedInUserWithKey, toolOutput } from "./helpers/chat";
import { shareCollection } from "./helpers/collections";
import { blockExternalFetch, scriptedModel } from "./helpers/mock-model";
import { trpcMutation, trpcQuery } from "./helpers/trpc";

// Whatever model the agent resolves comes from the current test's script.
const resolver = vi.hoisted(() => ({
  model: undefined as ReturnType<typeof scriptedModel> | undefined,
}));
vi.mock("~/lib/model-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/model-resolver")>()),
  resolveModel: () => {
    if (!resolver.model) throw new Error("No scripted model for this test");
    return resolver.model;
  },
}));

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

const ids = (items: { id: string }[]) => items.map((i) => i.id).sort();

/** A missing collection and an inaccessible one get the same refusal. */
const notFound = (collectionId: string) => ({
  error: {
    code: "COLLECTION_NOT_FOUND",
    message: `No collection ${collectionId} you can access. Call view_collections to list yours.`,
  },
});

const addItem = (
  app: App,
  headers: Headers,
  slug: string,
  collectionId: string,
) =>
  trpcMutation<Item>(app, headers, "items.create", {
    url: `https://example.com/${slug}`,
    collectionId,
  });

/** Has the agent call `toolName` with `input` and returns the tool's output. */
async function runTool<T = Record<string, unknown>>(
  app: App,
  signedIn: { user: { id: string }; headers: Headers },
  toolName: string,
  input: unknown,
) {
  resolver.model = scriptedModel([
    { toolCall: { toolName, input } },
    { text: "Done." },
  ]);
  const { status, body } = await sendChat(
    app,
    signedIn.headers,
    `Please run ${toolName}`,
  );
  expect(status).toBe(200);
  return toolOutput<T>(body);
}

describe("agent Dex tools via /chat", () => {
  let blocked: string[];
  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterEach(() => {
    expect(blocked, "no external request may be attempted").toEqual([]);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  async function seed(app: App) {
    const signedIn = await signedInUserWithKey(app);
    const create = (title: string, parentId?: string) =>
      trpcMutation<Collection>(app, signedIn.headers, "collections.create", {
        title,
        parentId,
      });
    const alpha = await create("Alpha");
    const alphaChild = await create("Alpha child", alpha.id);
    const stranger = await signedInUserWithKey(app);
    const foreign = await trpcMutation<Collection>(
      app,
      stranger.headers,
      "collections.create",
      { title: "Stranger's" },
    );
    return { signedIn, alpha, alphaChild, stranger, foreign };
  }

  describe("viewCollections", () => {
    it("returns the signed-in user's root collections with their role", async () => {
      const app = await createApp();
      const { signedIn, alpha } = await seed(app);

      const output = await runTool<{
        collections: Array<Record<string, unknown>>;
      }>(app, signedIn, "viewCollections", {});

      // Current behaviour: roots only (no sub-collections), as listed by
      // collections.getUserCollections.
      expect(output.collections).toEqual([
        expect.objectContaining({
          id: alpha.id,
          title: "Alpha",
          role: "owner",
          isShared: false,
        }),
      ]);
    });
  });

  describe("getCollectionItems", () => {
    it("returns items of a root or sub-collection the user owns", async () => {
      const app = await createApp();
      const { signedIn, alpha, alphaChild } = await seed(app);
      const alphaItem = await addItem(
        app,
        signedIn.headers,
        "quantum-gardening",
        alpha.id,
      );
      const childItem = await addItem(
        app,
        signedIn.headers,
        "quantum-knitting",
        alphaChild.id,
      );

      const root = await runTool<{
        success: boolean;
        pagination: { hasMore: boolean; nextCursor: string | null };
        collection: {
          id: string;
          role: string;
          resultCount: number;
          items: ToolItem[];
        };
      }>(app, signedIn, "getCollectionItems", { collectionId: alpha.id });
      expect(root.success).toBe(true);
      expect(root.pagination).toEqual({ hasMore: false, nextCursor: null });
      expect(root.collection).toMatchObject({
        id: alpha.id,
        role: "owner",
        resultCount: 2,
      });
      expect(ids(root.collection.items)).toEqual(ids([alphaItem, childItem]));

      // Unlike MCP, the agent can open a sub-collection directly.
      const child = await runTool<{ collection: { items: ToolItem[] } }>(
        app,
        signedIn,
        "getCollectionItems",
        { collectionId: alphaChild.id },
      );
      expect(child.collection.items).toEqual([
        {
          id: childItem.id,
          title: "quantum knitting",
          url: "https://example.com/quantum-knitting",
          tldr: "Summary of quantum knitting",
          tags: ["test"],
          placements: [
            {
              id: alphaChild.id,
              name: "Alpha child",
              parent: { id: alpha.id, name: "Alpha" },
            },
          ],
        },
      ]);
    });

    it("returns an error for a collection the user can't access", async () => {
      const app = await createApp();
      const { signedIn, foreign } = await seed(app);

      const output = await runTool(app, signedIn, "getCollectionItems", {
        collectionId: foreign.id,
      });

      expect(output).toEqual(notFound(foreign.id));
    });
  });

  describe("shared roots", () => {
    it("shows a member the root's sub-collection items, never a stranger's", async () => {
      const app = await createApp();
      const { signedIn, alpha, alphaChild, stranger, foreign } =
        await seed(app);
      const childItem = await addItem(
        app,
        signedIn.headers,
        "quantum-knitting",
        alphaChild.id,
      );
      const foreignItem = await addItem(
        app,
        stranger.headers,
        "quantum-stranger",
        foreign.id,
      );
      const member = await signedInUserWithKey(app);
      await shareCollection(app, signedIn.headers, member, alpha.id);

      const child = await runTool<{
        collection: { role: string; items: ToolItem[] };
      }>(app, member, "getCollectionItems", { collectionId: alphaChild.id });
      expect(child.collection.role).toBe("member");
      expect(ids(child.collection.items)).toEqual([childItem.id]);

      const byId = await runTool<{ items: ToolItem[] }>(
        app,
        member,
        "getItemsById",
        { itemIds: [childItem.id, foreignItem.id] },
      );
      expect(ids(byId.items)).toEqual([childItem.id]);

      const denied = await runTool(app, member, "getCollectionItems", {
        collectionId: foreign.id,
      });
      expect(denied).toEqual(notFound(foreign.id));
    });
  });

  describe("getItemsById", () => {
    it("returns the user's items in roots and sub-collections, never a stranger's", async () => {
      const app = await createApp();
      const { signedIn, alpha, alphaChild, stranger, foreign } =
        await seed(app);
      const alphaItem = await addItem(
        app,
        signedIn.headers,
        "quantum-gardening",
        alpha.id,
      );
      const childItem = await addItem(
        app,
        signedIn.headers,
        "quantum-knitting",
        alphaChild.id,
      );
      const foreignItem = await addItem(
        app,
        stranger.headers,
        "quantum-stranger",
        foreign.id,
      );

      const output = await runTool<{
        success: boolean;
        resultCount: number;
        items: ToolItem[];
      }>(app, signedIn, "getItemsById", {
        itemIds: [alphaItem.id, childItem.id, foreignItem.id],
      });

      expect(output.success).toBe(true);
      expect(output.resultCount).toBe(2);
      expect(ids(output.items)).toEqual(ids([alphaItem, childItem]));
      expect(output.items.find((i) => i.id === childItem.id)).toEqual({
        id: childItem.id,
        title: "quantum knitting",
        url: "https://example.com/quantum-knitting",
        tldr: "Summary of quantum knitting",
        tags: ["test"],
        placements: [
          {
            id: alphaChild.id,
            name: "Alpha child",
            parent: { id: alpha.id, name: "Alpha" },
          },
        ],
      });
    });
  });

  describe("searchItems", () => {
    it("searches the user's roots and sub-collections, never a stranger's", async () => {
      const app = await createApp();
      const { signedIn, alpha, alphaChild, stranger, foreign } =
        await seed(app);
      const alphaItem = await addItem(
        app,
        signedIn.headers,
        "quantum-gardening",
        alpha.id,
      );
      const childItem = await addItem(
        app,
        signedIn.headers,
        "quantum-knitting",
        alphaChild.id,
      );
      await addItem(app, stranger.headers, "quantum-stranger", foreign.id);

      const output = await runTool<{
        query: string;
        resultCount: number;
        items: ToolItem[];
      }>(app, signedIn, "searchItems", { query: "quantum" });

      expect(output.query).toBe("quantum");
      expect(output.resultCount).toBe(2);
      expect(ids(output.items)).toEqual(ids([alphaItem, childItem]));
      expect(output.items.find((i) => i.id === childItem.id)).toEqual({
        id: childItem.id,
        title: "quantum knitting",
        url: "https://example.com/quantum-knitting",
        tldr: "Summary of quantum knitting",
        tags: ["test"],
        placements: [
          {
            id: alphaChild.id,
            name: "Alpha child",
            parent: { id: alpha.id, name: "Alpha" },
          },
        ],
      });
    });

    it("finds items another member added to a shared root and its sub-collections", async () => {
      const app = await createApp();
      const { signedIn, alpha, alphaChild, stranger, foreign } =
        await seed(app);
      const beta = await trpcMutation<Collection>(
        app,
        signedIn.headers,
        "collections.create",
        { title: "Beta" },
      );
      const alphaItem = await addItem(
        app,
        signedIn.headers,
        "quantum-gardening",
        alpha.id,
      );
      await addItem(app, signedIn.headers, "quantum-baking", beta.id);
      await addItem(app, stranger.headers, "quantum-stranger", foreign.id);
      const member = await signedInUserWithKey(app);
      await shareCollection(app, signedIn.headers, member, alpha.id);
      const memberItem = await addItem(
        app,
        member.headers,
        "quantum-weaving",
        alphaChild.id,
      );

      const owner = await runTool<{ items: ToolItem[] }>(
        app,
        signedIn,
        "searchItems",
        { query: "weaving" },
      );
      expect(ids(owner.items)).toEqual([memberItem.id]);

      const asMember = await runTool<{ items: ToolItem[] }>(
        app,
        member,
        "searchItems",
        { query: "quantum" },
      );
      expect(ids(asMember.items)).toEqual(ids([alphaItem, memberItem]));
    });
  });

  describe("placements and pagination", () => {
    type Placement = {
      id: string;
      name: string;
      parent: { id: string; name: string } | null;
    };
    type PlacedItem = ToolItem & { placements: Placement[] };
    type Page = {
      pagination: { hasMore: boolean; nextCursor: string | null };
      collection: { items: PlacedItem[] };
    };
    const byId = <T extends { id: string }>(list: T[]) =>
      [...list].sort((a, b) => a.id.localeCompare(b.id));

    /**
     * Alpha holds `rootItem`; its two sub-collections hold `childItem` and
     * `child2Item`; `multi` (oldest) is then linked into both
     * sub-collections, so its latest add makes it the newest.
     */
    async function seedPlacements(app: App) {
      const s = await seed(app);
      const alphaChild2 = await trpcMutation<Collection>(
        app,
        s.signedIn.headers,
        "collections.create",
        { title: "Alpha second child", parentId: s.alpha.id },
      );
      const multi = await addItem(
        app,
        s.signedIn.headers,
        "quantum-juggling",
        s.alpha.id,
      );
      const rootItem = await addItem(
        app,
        s.signedIn.headers,
        "quantum-gardening",
        s.alpha.id,
      );
      const childItem = await addItem(
        app,
        s.signedIn.headers,
        "quantum-knitting",
        s.alphaChild.id,
      );
      const child2Item = await addItem(
        app,
        s.signedIn.headers,
        "quantum-baking",
        alphaChild2.id,
      );
      for (const collectionId of [s.alphaChild.id, alphaChild2.id]) {
        await trpcMutation(app, s.signedIn.headers, "collections.addItem", {
          collectionId,
          itemId: multi.id,
        });
      }
      // A stranger's private link to the same item never shows.
      await trpcMutation(app, s.stranger.headers, "collections.addItem", {
        collectionId: s.foreign.id,
        itemId: multi.id,
      });
      return { ...s, alphaChild2, multi, rootItem, childItem, child2Item };
    }

    it("lists each item once with every visible collection holding it", async () => {
      const app = await createApp();
      const s = await seedPlacements(app);
      const alpha = { id: s.alpha.id, name: "Alpha" };

      const output = await runTool<{ items: PlacedItem[] }>(
        app,
        s.signedIn,
        "getItemsById",
        { itemIds: [s.multi.id, s.rootItem.id] },
      );

      expect(output.items.map((i) => i.id)).toEqual([
        s.multi.id,
        s.rootItem.id,
      ]);
      expect(byId(output.items[0].placements)).toEqual(
        byId([
          { id: s.alpha.id, name: "Alpha", parent: null },
          { id: s.alphaChild.id, name: "Alpha child", parent: alpha },
          { id: s.alphaChild2.id, name: "Alpha second child", parent: alpha },
        ]),
      );
      expect(output.items[1].placements).toEqual([
        { id: s.alpha.id, name: "Alpha", parent: null },
      ]);
    });

    it("pages a root's and its sub-collections' items newest first with no repeats", async () => {
      const app = await createApp();
      const s = await seedPlacements(app);

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page: Page = await runTool<Page>(
          app,
          s.signedIn,
          "getCollectionItems",
          { collectionId: s.alpha.id, limit: 2, ...(cursor ? { cursor } : {}) },
        );
        seen.push(...page.collection.items.map((i) => i.id));
        cursor = page.pagination.nextCursor;
        pages++;
      } while (cursor && pages < 10);

      expect(pages).toBe(2);
      expect(seen).toEqual([
        s.multi.id,
        s.child2Item.id,
        s.childItem.id,
        s.rootItem.id,
      ]);

      const child = await runTool<Page>(app, s.signedIn, "getCollectionItems", {
        collectionId: s.alphaChild2.id,
      });
      expect(child.collection.items.map((i) => i.id)).toEqual([
        s.multi.id,
        s.child2Item.id,
      ]);
    });

    it("refuses a cursor issued for another collection", async () => {
      const app = await createApp();
      const s = await seedPlacements(app);
      const first = await runTool<Page>(app, s.signedIn, "getCollectionItems", {
        collectionId: s.alpha.id,
        limit: 1,
      });

      resolver.model = scriptedModel([
        {
          toolCall: {
            toolName: "getCollectionItems",
            input: {
              collectionId: s.alphaChild.id,
              cursor: first.pagination.nextCursor,
            },
          },
        },
        { text: "Done." },
      ]);
      const { status, body } = await sendChat(
        app,
        s.signedIn.headers,
        "Please run getCollectionItems",
      );

      expect(status).toBe(200);
      expect(toolOutput(body)).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            "This cursor isn't valid for this request. Call again without a cursor to start from the first page.",
        },
      });
    });

    it("reports IDs getItemsById couldn't return in notFound", async () => {
      const app = await createApp();
      const s = await seedPlacements(app);
      const strangerItem = await addItem(
        app,
        s.stranger.headers,
        "quantum-stranger",
        s.foreign.id,
      );

      const output = await runTool<{ items: PlacedItem[]; notFound: string[] }>(
        app,
        s.signedIn,
        "getItemsById",
        { itemIds: [strangerItem.id, s.childItem.id] },
      );

      expect(output.items.map((i) => i.id)).toEqual([s.childItem.id]);
      expect(output.notFound).toEqual([strangerItem.id]);
    });

    it("pages search results with limit and cursor", async () => {
      const app = await createApp();
      const s = await seedPlacements(app);

      const first = await runTool<{
        items: PlacedItem[];
        pagination: { hasMore: boolean; nextCursor: string | null };
      }>(app, s.signedIn, "searchItems", { query: "quantum", limit: 3 });
      expect(first.items).toHaveLength(3);
      expect(first.pagination.hasMore).toBe(true);

      const second = await runTool<{
        items: PlacedItem[];
        pagination: { hasMore: boolean; nextCursor: string | null };
      }>(app, s.signedIn, "searchItems", {
        query: "quantum",
        limit: 3,
        cursor: first.pagination.nextCursor,
      });
      expect(second.pagination).toEqual({ hasMore: false, nextCursor: null });
      expect(ids([...first.items, ...second.items])).toEqual(
        ids([s.multi, s.rootItem, s.childItem, s.child2Item]),
      );
    });
  });

  describe("addItemToCollection", () => {
    it("adds the item for the signed-in user, readable through tRPC", async () => {
      const app = await createApp();
      const { signedIn, alpha } = await seed(app);

      const output = await runTool<{ success: boolean; item: ToolItem }>(
        app,
        signedIn,
        "addItemToCollection",
        { collectionId: alpha.id, url: "example.com/quantum-sailing" },
      );

      expect(output).toEqual({
        success: true,
        alreadyExisted: false,
        item: {
          id: expect.any(String),
          title: "quantum sailing",
          url: "https://example.com/quantum-sailing",
          tldr: "Summary of quantum sailing",
          tags: ["test"],
          placements: [{ id: alpha.id, name: "Alpha", parent: null }],
        },
      });
      const collection = await trpcQuery<{ items: Item[] }>(
        app,
        signedIn.headers,
        "collections.get",
        { id: alpha.id },
      );
      expect(collection.items.map((i) => i.id)).toEqual([output.item.id]);
    });
  });

  describe("createCollection", () => {
    it("creates root and sub-collections for the signed-in user, readable through tRPC", async () => {
      const app = await createApp();
      const { signedIn, alpha } = await seed(app);

      const root = await runTool<{ success: boolean; collection: Collection }>(
        app,
        signedIn,
        "createCollection",
        { title: "Gamma" },
      );
      expect(root).toEqual({
        success: true,
        collection: { id: expect.any(String), title: "Gamma", parentId: null },
      });

      const child = await runTool<{ collection: Collection }>(
        app,
        signedIn,
        "createCollection",
        { title: "Alpha second child", parentId: alpha.id },
      );
      expect(child.collection).toMatchObject({
        title: "Alpha second child",
        parentId: alpha.id,
      });

      const listed = await trpcQuery<Collection[]>(
        app,
        signedIn.headers,
        "collections.getUserCollections",
      );
      expect(listed.map((c) => c.title).sort()).toEqual(["Alpha", "Gamma"]);
      const subs = await trpcQuery<Collection[]>(
        app,
        signedIn.headers,
        "collections.getSubCollections",
        { parentId: alpha.id },
      );
      expect(subs.map((c) => c.id)).toContain(child.collection.id);
    });
  });
});
