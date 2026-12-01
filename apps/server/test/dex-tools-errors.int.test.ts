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
import { logger } from "~/lib/logger";
import { itemService } from "~/services/item.service";
import { createMcpApiKey } from "./helpers/auth";
import { sendChat, signedInUserWithKey, toolOutput } from "./helpers/chat";
import { shareCollection } from "./helpers/collections";
import { callMcpTool } from "./helpers/mcp";
import { blockExternalFetch, scriptedModel } from "./helpers/mock-model";
import { trpcMutation } from "./helpers/trpc";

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
type ToolError = { error: { code: string; message: string } };

/** The agent's key for each tool; MCP uses the tool name itself. */
const AGENT_TOOL = {
  view_collections: "viewCollections",
  add_item_to_collection: "addItemToCollection",
  search_items: "searchItems",
  create_collection: "createCollection",
  get_collection_items: "getCollectionItems",
  get_items_by_id: "getItemsById",
} as const;
type ToolName = keyof typeof AGENT_TOOL;

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

const noCollection = (id: string) =>
  `No collection ${id} you can access. Call view_collections to list yours.`;

/**
 * A user who can reach the tools both ways: through the agent (signed in,
 * with a provider key) and through MCP (a full_access API key). They own
 * "Alpha" with sub-collection "Alpha child"; a stranger owns "Stranger's".
 */
async function seed(app: App) {
  const signedIn = await signedInUserWithKey(app);
  const { key } = await createMcpApiKey(signedIn.user.id, {
    mode: "full_access",
  });
  const create = (headers: Headers, title: string, parentId?: string) =>
    trpcMutation<Collection>(app, headers, "collections.create", {
      title,
      parentId,
    });
  const alpha = await create(signedIn.headers, "Alpha");
  const alphaChild = await create(signedIn.headers, "Alpha child", alpha.id);
  const stranger = await signedInUserWithKey(app);
  const foreign = await create(stranger.headers, "Stranger's");
  return { signedIn, key, alpha, alphaChild, stranger, foreign };
}

type Caller = Awaited<ReturnType<typeof seed>>;

/** Runs `tool` through the agent and returns what the tool gave the model. */
async function viaAgent<T>(
  app: App,
  caller: Pick<Caller, "signedIn">,
  tool: ToolName,
  input: Record<string, unknown>,
) {
  resolver.model = scriptedModel([
    { toolCall: { toolName: AGENT_TOOL[tool], input } },
    { text: "Done." },
  ]);
  const { status, body } = await sendChat(
    app,
    caller.signedIn.headers,
    `Please run ${tool}`,
  );
  expect(status).toBe(200);
  return toolOutput<T>(body);
}

/**
 * Runs `tool` with `input` through MCP and the agent, asserts both return
 * the same body (an MCP error result when it is a refusal) and returns it.
 */
async function viaBoth<T = ToolError>(
  app: App,
  caller: Pick<Caller, "signedIn" | "key">,
  tool: ToolName,
  input: Record<string, unknown>,
) {
  const mcp = await callMcpTool<T>(app, caller.key, tool, input);
  const agent = await viaAgent<T>(app, caller, tool, input);
  expect(agent, "agent and MCP return the same body").toEqual(mcp.body);
  const refused = typeof mcp.body === "object" && "error" in mcp.body!;
  expect(mcp.isError, "MCP flags refusals as errors").toBe(refused);
  return mcp.body;
}

describe("Dex tool errors via MCP and the agent", () => {
  let blocked: string[];
  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterEach(() => {
    expect(blocked, "no external request may be attempted").toEqual([]);
    vi.restoreAllMocks();
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  describe("input checks", () => {
    it("rejects a collectionId that isn't an ID", async () => {
      const app = await createApp();
      const s = await seed(app);

      const body = await viaBoth(app, s, "get_collection_items", {
        collectionId: "Reading list",
      });

      expect(body).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            'collectionId must be an ID returned by view_collections, not a title. Got "Reading list".',
        },
      });
    });

    it("rejects a parentId that isn't an ID", async () => {
      const app = await createApp();
      const s = await seed(app);

      const body = await viaBoth(app, s, "create_collection", {
        title: "Gamma",
        parentId: "Alpha",
      });

      expect(body).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            'parentId must be an ID returned by view_collections, not a title. Got "Alpha".',
        },
      });
    });

    it.each([0, 51, 2.5])("rejects limit %s", async (limit) => {
      const app = await createApp();
      const s = await seed(app);

      const body = await viaBoth(app, s, "get_collection_items", {
        collectionId: s.alpha.id,
        limit,
      });

      expect(body).toEqual({
        error: {
          code: "INVALID_INPUT",
          message: `limit must be a whole number from 1 to 50. Got ${limit}.`,
        },
      });
    });

    it.each([
      "ftp://example.com/file",
      "javascript:alert(1)",
      "not a url",
      "example.com/page",
      "//example.com/page",
    ])("rejects url %j and saves nothing", async (url) => {
      const app = await createApp();
      const s = await seed(app);

      const body = await viaBoth(app, s, "add_item_to_collection", {
        collectionId: s.alpha.id,
        url,
      });

      expect(body).toEqual({
        error: {
          code: "INVALID_INPUT",
          message: `url must be a full URL starting with http:// or https://, such as https://example.com/page. Got "${url}".`,
        },
      });
      const items = await viaBoth<{ collection: { items: unknown[] } }>(
        app,
        s,
        "get_collection_items",
        { collectionId: s.alpha.id },
      );
      expect(items.collection.items).toEqual([]);
    });

    it("rejects a blank or over-long title and trims a valid one", async () => {
      const app = await createApp();
      const s = await seed(app);

      expect(
        await viaBoth(app, s, "create_collection", { title: "   " }),
      ).toEqual({
        error: {
          code: "INVALID_INPUT",
          message: "title must not be blank. Use a short, descriptive title.",
        },
      });
      expect(
        await viaBoth(app, s, "create_collection", { title: "x".repeat(101) }),
      ).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            "title must be at most 100 characters; got 101. Use a short, descriptive title.",
        },
      });

      const created = await viaAgent<{ collection: Collection }>(
        app,
        s,
        "create_collection",
        { title: `  ${"y".repeat(100)}  ` },
      );
      expect(created.collection.title).toBe("y".repeat(100));
    });

    it("rejects a blank or over-long search query", async () => {
      const app = await createApp();
      const s = await seed(app);

      expect(await viaBoth(app, s, "search_items", { query: " " })).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            "query must not be blank. Pass a few keywords that describe what to find.",
        },
      });
      expect(
        await viaBoth(app, s, "search_items", { query: "q".repeat(201) }),
      ).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            "query must be at most 200 characters; got 201. Pass a few keywords that describe what to find.",
        },
      });
    });

    it("takes at most 5 distinct item IDs, all of them IDs", async () => {
      const app = await createApp();
      const s = await seed(app);
      const six = Array.from(
        { length: 6 },
        (_, i) => `00000000-0000-4000-8000-00000000000${i}`,
      );

      expect(
        await viaBoth(app, s, "get_items_by_id", { itemIds: six }),
      ).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            "itemIds takes 1 to 5 distinct IDs per call; got 6. Split them across several calls.",
        },
      });
      expect(await viaBoth(app, s, "get_items_by_id", { itemIds: [] })).toEqual(
        {
          error: {
            code: "INVALID_INPUT",
            message:
              "itemIds takes 1 to 5 distinct IDs per call; got 0. Split them across several calls.",
          },
        },
      );
      expect(
        await viaBoth(app, s, "get_items_by_id", {
          itemIds: [MISSING_ID, "quantum gardening"],
        }),
      ).toEqual({
        error: {
          code: "INVALID_INPUT",
          message:
            'itemIds must hold item IDs returned by search_items or get_collection_items, not titles or URLs. Not IDs: "quantum gardening".',
        },
      });
    });

    it("drops duplicate item IDs before counting", async () => {
      const app = await createApp();
      const s = await seed(app);
      const item = await trpcMutation<{ id: string }>(
        app,
        s.signedIn.headers,
        "items.create",
        {
          url: "https://example.com/quantum-gardening",
          collectionId: s.alpha.id,
        },
      );

      const body = await viaBoth<{ resultCount: number; items: unknown[] }>(
        app,
        s,
        "get_items_by_id",
        { itemIds: Array(6).fill(item.id) },
      );

      expect(body.resultCount).toBe(1);
      expect(body.items).toEqual([expect.objectContaining({ id: item.id })]);
    });

    it("treats null optional params as not given", async () => {
      const app = await createApp();
      const s = await seed(app);
      await trpcMutation(app, s.signedIn.headers, "items.create", {
        url: "https://example.com/quantum-rowing",
        collectionId: s.alpha.id,
      });

      const page = await viaBoth<{
        pagination: { hasMore: boolean };
        collection: { items: unknown[] };
      }>(app, s, "get_collection_items", {
        collectionId: s.alpha.id,
        limit: null,
        cursor: null,
      });
      expect(page.collection.items).toHaveLength(1);

      const found = await viaBoth<{ resultCount: number }>(
        app,
        s,
        "search_items",
        { query: "quantum rowing", limit: null, cursor: null },
      );
      expect(found.resultCount).toBe(1);

      type Created = { collection: Collection };
      const mcpRoot = await callMcpTool<Created>(
        app,
        s.key,
        "create_collection",
        { title: "Gamma", parentId: null },
      );
      const agentRoot = await viaAgent<Created>(app, s, "create_collection", {
        title: "Delta",
        parentId: null,
      });
      expect(mcpRoot.body.collection).toMatchObject({
        title: "Gamma",
        parentId: null,
      });
      expect(agentRoot.collection).toMatchObject({
        title: "Delta",
        parentId: null,
      });
    });
  });

  describe("collections the caller can't access", () => {
    it("answer the same whether missing or someone else's", async () => {
      const app = await createApp();
      const s = await seed(app);

      for (const id of [MISSING_ID, s.foreign.id]) {
        const notFound = {
          error: { code: "COLLECTION_NOT_FOUND", message: noCollection(id) },
        };
        expect(
          await viaBoth(app, s, "get_collection_items", { collectionId: id }),
        ).toEqual(notFound);
        expect(
          await viaBoth(app, s, "add_item_to_collection", {
            collectionId: id,
            url: "https://example.com/quantum-rowing",
          }),
        ).toEqual(notFound);
        expect(
          await viaBoth(app, s, "create_collection", {
            title: "Sneaky",
            parentId: id,
          }),
        ).toEqual(notFound);
      }
    });

    it("answer the same for a collection_specific key outside its scope", async () => {
      const app = await createApp();
      const s = await seed(app);
      const beta = await trpcMutation<Collection>(
        app,
        s.signedIn.headers,
        "collections.create",
        { title: "Beta" },
      );
      const { key } = await createMcpApiKey(s.signedIn.user.id, {
        mode: "collection_specific",
        collectionIds: [s.alpha.id],
      });

      for (const id of [beta.id, s.foreign.id, MISSING_ID]) {
        const { isError, body } = await callMcpTool(
          app,
          key,
          "get_collection_items",
          { collectionId: id },
        );
        expect(isError).toBe(true);
        expect(body).toEqual({
          error: { code: "COLLECTION_NOT_FOUND", message: noCollection(id) },
        });
      }
    });
  });

  describe("permission refusals", () => {
    it("refuses a member creating a sub-collection, naming the collection", async () => {
      const app = await createApp();
      const s = await seed(app);
      const member = await signedInUserWithKey(app);
      await shareCollection(app, s.signedIn.headers, member, s.alpha.id);
      const { key } = await createMcpApiKey(member.user.id, {
        mode: "full_access",
      });

      const body = await viaBoth(
        app,
        { signedIn: member, key },
        "create_collection",
        { title: "Member's", parentId: s.alpha.id },
      );

      expect(body).toEqual({
        error: {
          code: "FORBIDDEN",
          message: `Your role in collection ${s.alpha.id} doesn't allow creating sub-collections there. Tell the user; an owner or admin of that collection can create it.`,
        },
      });
    });

    it("refuses collection creation for a collection_specific key", async () => {
      const app = await createApp();
      const s = await seed(app);
      const { key } = await createMcpApiKey(s.signedIn.user.id, {
        mode: "collection_specific",
        collectionIds: [s.alpha.id],
      });

      const { isError, body } = await callMcpTool(
        app,
        key,
        "create_collection",
        { title: "Gamma" },
      );

      expect(isError).toBe(true);
      expect(body).toEqual({
        error: {
          code: "FORBIDDEN",
          message:
            "This API key is limited to specific collections, so it can't create collections. Tell the user to create it in Dex or use a full-access key.",
        },
      });
    });
  });

  describe("empty results", () => {
    it("are not errors and say there are no more items", async () => {
      const app = await createApp();
      const s = await seed(app);

      const empty = await viaBoth<{
        success: boolean;
        message: string;
        pagination: { hasMore: boolean };
        collection: { items: unknown[] };
      }>(app, s, "get_collection_items", { collectionId: s.alphaChild.id });
      expect(empty.success).toBe(true);
      expect(empty.pagination.hasMore).toBe(false);
      expect(empty.message).toBe("No more items");
      expect(empty.collection.items).toEqual([]);

      const none = await viaBoth<{
        resultCount: number;
        message: string;
        items: unknown[];
        pagination: { hasMore: boolean };
      }>(app, s, "search_items", { query: "nothing-matches-this" });
      expect(none).toMatchObject({
        resultCount: 0,
        message: "No more items",
        items: [],
        pagination: { hasMore: false },
      });
    });

    it("the last page of items says there are no more after it", async () => {
      const app = await createApp();
      const s = await seed(app);
      for (const url of [
        "https://example.com/quantum-rowing",
        "https://example.com/quantum-sailing",
      ]) {
        await trpcMutation(app, s.signedIn.headers, "items.create", {
          url,
          collectionId: s.alphaChild.id,
        });
      }

      type Page = {
        message?: string;
        pagination: { hasMore: boolean; nextCursor: string | null };
      };
      const first = await viaBoth<Page>(app, s, "get_collection_items", {
        collectionId: s.alphaChild.id,
        limit: 1,
      });
      expect(first.message).toBeUndefined();
      const last = await viaBoth<Page & { collection: { items: unknown[] } }>(
        app,
        s,
        "get_collection_items",
        {
          collectionId: s.alphaChild.id,
          limit: 1,
          cursor: first.pagination.nextCursor,
        },
      );
      expect(last.collection.items).toHaveLength(1);
      expect(last.pagination).toEqual({ hasMore: false, nextCursor: null });
      expect(last.message).toBe("No more items after this page.");

      const firstHit = await viaBoth<Page>(app, s, "search_items", {
        query: "quantum",
        limit: 1,
      });
      expect(firstHit.message).toBeUndefined();
      const lastHit = await viaBoth<Page & { resultCount: number }>(
        app,
        s,
        "search_items",
        { query: "quantum", limit: 1, cursor: firstHit.pagination.nextCursor },
      );
      expect(lastHit.resultCount).toBe(1);
      expect(lastHit.pagination.hasMore).toBe(false);
      expect(lastHit.message).toBe("No more items after this page.");
    });

    it("paging past the end returns no items and says so", async () => {
      const app = await createApp();
      const s = await seed(app);
      await trpcMutation(app, s.signedIn.headers, "items.create", {
        url: "https://example.com/quantum-rowing",
        collectionId: s.alphaChild.id,
      });
      await trpcMutation(app, s.signedIn.headers, "items.create", {
        url: "https://example.com/quantum-sailing",
        collectionId: s.alphaChild.id,
      });

      type Page = {
        message?: string;
        pagination: { hasMore: boolean; nextCursor: string | null };
        collection: { items: Array<{ id: string }> };
      };
      const first = await callMcpTool<Page>(
        app,
        s.key,
        "get_collection_items",
        { collectionId: s.alphaChild.id, limit: 1 },
      );
      expect(first.body.message).toBeUndefined();
      expect(first.body.pagination.hasMore).toBe(true);
      // Remove the older item, the only one after the cursor, so the cursor
      // now points past the end of the collection.
      const older = await callMcpTool<Page>(
        app,
        s.key,
        "get_collection_items",
        {
          collectionId: s.alphaChild.id,
          limit: 1,
          cursor: first.body.pagination.nextCursor,
        },
      );
      await trpcMutation(app, s.signedIn.headers, "collections.removeItem", {
        collectionId: s.alphaChild.id,
        itemId: older.body.collection.items[0].id,
      });

      const past = await viaBoth<Page>(app, s, "get_collection_items", {
        collectionId: s.alphaChild.id,
        limit: 1,
        cursor: first.body.pagination.nextCursor,
      });
      expect(past).toEqual({
        success: true,
        message: "No more items",
        pagination: { hasMore: false, nextCursor: null },
        collection: expect.objectContaining({ items: [], resultCount: 0 }),
      });
    });
  });

  describe("unexpected failures", () => {
    it("return a generic error with no internals, logged once per call", async () => {
      const app = await createApp();
      const s = await seed(app);
      vi.spyOn(itemService, "enrichUrl").mockRejectedValue(
        new Error("connection to db-internal:5432 reset"),
      );
      const errorLog = vi.spyOn(logger, "error");

      const body = await viaBoth(app, s, "add_item_to_collection", {
        collectionId: s.alpha.id,
        url: "https://example.com/quantum-rowing",
      });

      expect(body).toEqual({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message:
            "Something went wrong on our side while running add_item_to_collection. Try once more; if it fails again, tell the user.",
        },
      });
      const toolErrors = errorLog.mock.calls.filter(
        ([fields]) =>
          (fields as { tool?: string }).tool === "add_item_to_collection",
      );
      expect(toolErrors).toHaveLength(2); // one per surface
    });
  });
});
