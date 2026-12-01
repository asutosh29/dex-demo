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
import { createMcpApiKey } from "./helpers/auth";
import { sendChat, signedInUserWithKey, toolOutput } from "./helpers/chat";
import { shareCollection } from "./helpers/collections";
import { callMcpTool } from "./helpers/mcp";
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
type Placement = {
  id: string;
  name: string;
  parent: { id: string; name: string } | null;
};
type PlacedItem = Item & { placements: Placement[] };
type AddResult = {
  success: boolean;
  alreadyExisted: boolean;
  item: PlacedItem;
};
type CreateResult = {
  success: boolean;
  collection: Collection;
  warning?: string;
};
type ToolError = { error: { code: string; message: string } };

/** The agent's key for each tool; MCP uses the tool name itself. */
const AGENT_TOOL = {
  add_item_to_collection: "addItemToCollection",
  create_collection: "createCollection",
  search_items: "searchItems",
} as const;
type ToolName = keyof typeof AGENT_TOOL;

/**
 * A user who can reach the tools both ways (signed in with a provider key,
 * and a full_access API key). They own "Alpha" with sub-collection "Alpha
 * child" and "Beta"; a stranger owns "Stranger's".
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
  const beta = await create(signedIn.headers, "Beta");
  const stranger = await signedInUserWithKey(app);
  const foreign = await create(stranger.headers, "Stranger's");
  return { signedIn, key, alpha, alphaChild, beta, stranger, foreign };
}

type Caller = Pick<Awaited<ReturnType<typeof seed>>, "signedIn" | "key">;

const saveItem = (
  app: App,
  headers: Headers,
  url: string,
  collectionId: string,
) => trpcMutation<Item>(app, headers, "items.create", { url, collectionId });

const surfaces = {
  async mcp<T>(app: App, caller: Caller, tool: ToolName, input: object) {
    const { body } = await callMcpTool<T>(
      app,
      caller.key,
      tool,
      input as Record<string, unknown>,
    );
    return body;
  },
  async agent<T>(app: App, caller: Caller, tool: ToolName, input: object) {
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
  },
};

describe.each(["mcp", "agent"] as const)("Dex write tools via %s", (via) => {
  const call = surfaces[via];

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

  describe("add_item_to_collection", () => {
    it("returns a new item with alreadyExisted false and its placement", async () => {
      const app = await createApp();
      const s = await seed(app);

      const body = await call<AddResult>(app, s, "add_item_to_collection", {
        collectionId: s.alphaChild.id,
        url: "https://example.com/quantum-sailing",
      });

      expect(body).toEqual({
        success: true,
        alreadyExisted: false,
        item: {
          id: expect.any(String),
          title: "quantum sailing",
          url: "https://example.com/quantum-sailing",
          tldr: "Summary of quantum sailing",
          tags: ["test"],
          placements: [
            {
              id: s.alphaChild.id,
              name: "Alpha child",
              parent: { id: s.alpha.id, name: "Alpha" },
            },
          ],
        },
      });
    });

    it("links an existing visible URL into the target instead of duplicating it", async () => {
      const app = await createApp();
      const s = await seed(app);
      const url = "https://example.com/quantum-sailing";
      const existing = await saveItem(app, s.signedIn.headers, url, s.alpha.id);

      const body = await call<AddResult>(app, s, "add_item_to_collection", {
        collectionId: s.beta.id,
        url: "https://example.com/quantum-sailing",
      });

      expect(body.success).toBe(true);
      expect(body.alreadyExisted).toBe(true);
      expect(body.item.id).toBe(existing.id);
      expect(
        [...body.item.placements].sort((a, b) => a.name.localeCompare(b.name)),
      ).toEqual([
        { id: s.alpha.id, name: "Alpha", parent: null },
        { id: s.beta.id, name: "Beta", parent: null },
      ]);

      const beta = await trpcQuery<{ items: Item[] }>(
        app,
        s.signedIn.headers,
        "collections.get",
        { id: s.beta.id },
      );
      expect(beta.items.map((i) => i.id)).toEqual([existing.id]);

      const found = await call<{ items: Item[] }>(app, s, "search_items", {
        query: "quantum sailing",
      });
      expect(found.items.filter((i) => i.url === url)).toHaveLength(1);
    });

    it("links a URL another member saved in a shared collection", async () => {
      const app = await createApp();
      const s = await seed(app);
      const member = await signedInUserWithKey(app);
      await shareCollection(app, s.signedIn.headers, member, s.alpha.id);
      const existing = await saveItem(
        app,
        member.headers,
        "https://example.com/quantum-rowing",
        s.alphaChild.id,
      );

      const body = await call<AddResult>(app, s, "add_item_to_collection", {
        collectionId: s.beta.id,
        url: "https://example.com/quantum-rowing",
      });

      expect(body.alreadyExisted).toBe(true);
      expect(body.item.id).toBe(existing.id);
      expect(body.item.placements.map((p) => p.id).sort()).toEqual(
        [s.alphaChild.id, s.beta.id].sort(),
      );
    });

    it("returns the item as already existing when it is in the target already", async () => {
      const app = await createApp();
      const s = await seed(app);
      const url = "https://example.com/quantum-sailing";
      const existing = await saveItem(app, s.signedIn.headers, url, s.alpha.id);

      const body = await call<AddResult>(app, s, "add_item_to_collection", {
        collectionId: s.alpha.id,
        url,
      });

      expect(body.alreadyExisted).toBe(true);
      expect(body.item.id).toBe(existing.id);
      expect(body.item.placements).toEqual([
        { id: s.alpha.id, name: "Alpha", parent: null },
      ]);
    });

    it("creates a new item when only a stranger saved the URL, revealing nothing", async () => {
      const app = await createApp();
      const s = await seed(app);
      const url = "https://example.com/quantum-secret";
      const theirs = await saveItem(app, s.stranger.headers, url, s.foreign.id);

      const body = await call<AddResult>(app, s, "add_item_to_collection", {
        collectionId: s.alpha.id,
        url,
      });

      expect(body.alreadyExisted).toBe(false);
      expect(body.item.id).not.toBe(theirs.id);
      expect(body.item.placements).toEqual([
        { id: s.alpha.id, name: "Alpha", parent: null },
      ]);
      expect(JSON.stringify(body)).not.toContain(s.foreign.id);

      const foreign = await trpcQuery<{ items: Item[] }>(
        app,
        s.stranger.headers,
        "collections.get",
        { id: s.foreign.id },
      );
      expect(foreign.items.map((i) => i.id)).toEqual([theirs.id]);
    });
  });

  describe("create_collection", () => {
    it("refuses a parent that is a sub-collection, naming the root to use", async () => {
      const app = await createApp();
      const s = await seed(app);

      const body = await call<ToolError>(app, s, "create_collection", {
        title: "Grandchild",
        parentId: s.alphaChild.id,
      });

      expect(body).toEqual({
        error: {
          code: "NESTING_TOO_DEEP",
          message: `Collection ${s.alphaChild.id} is already a sub-collection, and collections nest only one level deep. To create a sibling, use its root "Alpha" (${s.alpha.id}) as parentId; or ask the user where it should go.`,
        },
      });
      const subs = await trpcQuery<Collection[]>(
        app,
        s.signedIn.headers,
        "collections.getSubCollections",
        { parentId: s.alpha.id },
      );
      expect(subs.map((c) => c.title)).toEqual(["Alpha child"]);
    });

    it("creates a root with a duplicate title and warns about the existing one", async () => {
      const app = await createApp();
      const s = await seed(app);

      const body = await call<CreateResult>(app, s, "create_collection", {
        title: " alpha ",
      });

      expect(body).toEqual({
        success: true,
        collection: { id: expect.any(String), title: "alpha", parentId: null },
        warning: `You already have a collection titled "Alpha" (${s.alpha.id}) here. A second one was created anyway; tell the user in case they meant the existing one.`,
      });
      expect(body.collection.id).not.toBe(s.alpha.id);
    });

    it("creates a sub-collection with a duplicate title and warns about the existing one", async () => {
      const app = await createApp();
      const s = await seed(app);

      const body = await call<CreateResult>(app, s, "create_collection", {
        title: "Alpha child",
        parentId: s.alpha.id,
      });

      expect(body.success).toBe(true);
      expect(body.collection).toMatchObject({
        title: "Alpha child",
        parentId: s.alpha.id,
      });
      expect(body.warning).toBe(
        `You already have a collection titled "Alpha child" (${s.alphaChild.id}) here. A second one was created anyway; tell the user in case they meant the existing one.`,
      );
    });

    it("doesn't warn about titles in other places or in a stranger's collections", async () => {
      const app = await createApp();
      const s = await seed(app);

      const root = await call<CreateResult>(app, s, "create_collection", {
        title: "Stranger's",
      });
      const sub = await call<CreateResult>(app, s, "create_collection", {
        title: "Beta",
        parentId: s.alpha.id,
      });

      expect(root.success).toBe(true);
      expect(root).not.toHaveProperty("warning");
      expect(sub.success).toBe(true);
      expect(sub).not.toHaveProperty("warning");
    });
  });
});

describe("add_item_to_collection under concurrency", () => {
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

  it("parallel adds of the same URL create one item", async () => {
    const app = await createApp();
    const s = await seed(app);
    const url = "https://example.com/quantum-racing";
    const targets = [s.alpha.id, s.alphaChild.id, s.beta.id, s.alpha.id];

    const results = await Promise.all(
      targets.map((collectionId) =>
        callMcpTool<AddResult>(app, s.key, "add_item_to_collection", {
          collectionId,
          url,
        }),
      ),
    );

    for (const { isError } of results) expect(isError).toBe(false);
    const itemIds = new Set(results.map(({ body }) => body.item.id));
    expect(itemIds.size).toBe(1);
    expect(
      results.filter(({ body }) => !body.alreadyExisted),
      "exactly one call creates the item",
    ).toHaveLength(1);

    const { body: found } = await callMcpTool<{ items: PlacedItem[] }>(
      app,
      s.key,
      "search_items",
      { query: "quantum racing" },
    );
    expect(found.items).toHaveLength(1);
    expect(found.items[0].placements.map((p) => p.id).sort()).toEqual(
      [s.alpha.id, s.alphaChild.id, s.beta.id].sort(),
    );
  });
});
