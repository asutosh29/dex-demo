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
    signedIn.user.id,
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
        },
      ]);
    });

    it("returns an error for a collection the user can't access", async () => {
      const app = await createApp();
      const { signedIn, foreign } = await seed(app);

      const output = await runTool(app, signedIn, "getCollectionItems", {
        collectionId: foreign.id,
      });

      expect(output).toEqual({
        error: "Collection not found or access denied",
      });
    });
  });

  describe("getItemsById", () => {
    it("returns the user's items in root collections only", async () => {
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

      // Known gap: items in sub-collections are not found (fixed in phase 4).
      expect(output).toEqual({
        success: true,
        resultCount: 1,
        items: [
          {
            id: alphaItem.id,
            title: "quantum gardening",
            url: "https://example.com/quantum-gardening",
            tldr: "Summary of quantum gardening",
            tags: ["test"],
          },
        ],
      });
    });
  });

  describe("searchItems", () => {
    it("searches every item the user created, sub-collections included", async () => {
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
      });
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
        item: {
          id: expect.any(String),
          title: "quantum sailing",
          url: "https://example.com/quantum-sailing",
          tldr: "Summary of quantum sailing",
          tags: ["test"],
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
