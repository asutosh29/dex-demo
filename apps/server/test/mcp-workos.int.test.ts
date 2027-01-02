import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { createApp, type App } from "~/app";
import { db } from "~/db/client";
import { and, eq } from "drizzle-orm";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
  user,
  userCollectionsTable,
} from "~/db/schema";
import {
  decodeWorkosGrant,
  encodeWorkosGrant,
  encodeWorkosGrantId,
  workosGrantClaim,
  type WorkosGrant,
} from "~/mcp/workos-consent";
import {
  createStoredGrant,
  listUserMcpConnections,
  revokeUserMcpConnection,
} from "~/mcp/workos-grant-store";
import { McpScope } from "~/mcp/scopes";
import { createMcpApiKey } from "./helpers/auth";
import { rpcMessage } from "./helpers/mcp";

vi.mock("~/services/agent/tag", () => {
  const unavailable = {
    generate: async () => {
      throw new Error("Enrichment provider unavailable");
    },
  };
  return {
    WebpageTaggerAgent: unavailable,
    WebpageTaggerAgentWithTitle: unavailable,
  };
});

const config = vi.hoisted(() => {
  const value = {
    WORKOS_API_KEY: "sk_test_fixture",
    WORKOS_ISSUER: "https://dex-test.authkit.example",
    MCP_RESOURCE_URL: "https://dex-demo.example/mcp",
  };
  for (const [key, val] of Object.entries(value)) vi.stubEnv(key, val);
  return value;
});

const metadataPath = "/.well-known/oauth-protected-resource/mcp";

const demoUser = "demo-oauth-user";
const otherUser = "other-oauth-user";
const rootId = "00000000-0000-4000-8000-0000000000a1";
const childId = "00000000-0000-4000-8000-0000000000a2";
const otherId = "00000000-0000-4000-8000-0000000000a3";
const foreignId = "00000000-0000-4000-8000-0000000000a4";
const fallbackItemUrl = "https://example.test/mcp-write-fallback";

const allScopes = [
  McpScope.ITEMS_SEARCH,
  McpScope.ITEMS_READ,
  McpScope.COLLECTIONS_READ,
];

function grant(
  rows: Array<[collectionId: string, scopes: McpScope[]]>,
): WorkosGrant {
  return {
    collections: rows.map(([collectionId, scopes]) => ({
      collectionId,
      scopes,
    })),
  };
}

const defaultGrant = grant([[rootId, allScopes]]);

it("lets MCP clients discover the configured WorkOS issuer from the bearer challenge", async () => {
  const app = await createApp();
  const challenge = await app.request("/mcp");
  expect(challenge.status).toBe(401);
  expect(challenge.headers.get("WWW-Authenticate")).toBe(
    `Bearer resource_metadata="https://dex-demo.example${metadataPath}"`,
  );

  const metadata = await app.request(metadataPath);
  expect(metadata.status).toBe(200);
  expect(await metadata.json()).toMatchObject({
    resource: config.MCP_RESOURCE_URL,
    authorization_servers: [config.WORKOS_ISSUER],
    bearer_methods_supported: ["header"],
  });
});

const signingKeys = generateKeyPair("RS256");

beforeAll(async () => {
  const publicKey = await exportJWK((await signingKeys).publicKey);
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0]) => {
    if (String(input) === `${config.WORKOS_ISSUER}/oauth2/jwks`) {
      return Response.json({ keys: [{ ...publicKey, kid: "staging-key" }] });
    }
    if (String(input) === fallbackItemUrl) {
      return new Response(
        "<title>MCP write fallback</title><meta name='description' content='Page metadata remains available'>",
        { headers: { "content-type": "text/html" } },
      );
    }
    throw new Error("Unexpected outbound request");
  });

  await db.insert(user).values([
    {
      id: demoUser,
      name: "The demo account",
      email: "demo-oauth@example.test",
      status: "active",
    },
    {
      id: otherUser,
      name: "Another active account",
      email: "other-oauth@example.test",
      status: "active",
    },
  ]);

  await db.insert(collectionsTable).values([
    { id: rootId, title: "Demo root" },
    { id: childId, title: "Demo child", parentId: rootId },
    { id: otherId, title: "Other root" },
    { id: foreignId, title: "Foreign root" },
  ]);
  await db.insert(userCollectionsTable).values([
    { userId: demoUser, collectionId: rootId, role: "owner" },
    { userId: demoUser, collectionId: otherId, role: "owner" },
    { userId: otherUser, collectionId: otherId, role: "owner" },
    { userId: otherUser, collectionId: foreignId, role: "owner" },
  ]);
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function signAccessToken(
  claims: JWTPayload = {},
  options: {
    key?: CryptoKey;
    grant?: WorkosGrant | null;
    allowRootCreate?: boolean;
    legacyV2?: boolean;
    storedGrantId?: string;
  } = {},
) {
  const selected = options.grant === undefined ? defaultGrant : options.grant;
  const subject = typeof claims.sub === "string" ? claims.sub : demoUser;
  let grantValue: string | undefined;
  if (options.storedGrantId) {
    grantValue = encodeWorkosGrantId(options.storedGrantId);
  } else if (selected) {
    if (options.legacyV2) {
      grantValue = encodeWorkosGrant(selected);
    } else {
      const grantId = await createStoredGrant({
        userId: subject,
        issuer: config.WORKOS_ISSUER,
        grant: selected,
        allowRootCreate: options.allowRootCreate ?? false,
      });
      grantValue = encodeWorkosGrantId(grantId);
    }
  }
  return new SignJWT({
    iss: config.WORKOS_ISSUER,
    aud: config.MCP_RESOURCE_URL,
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: subject,
    sid: "consent_fixture",
    client_id: "https://mcp-client.example/metadata",
    scope: "openid",
    ...(grantValue ? { [workosGrantClaim]: grantValue } : {}),
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "staging-key" })
    .sign(options.key ?? (await signingKeys).privateKey);
}

function rpc(
  app: App,
  token: string,
  method: string,
  params?: object,
  headers: Record<string, string> = {},
) {
  return app.request("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

async function toolNames(app: App, token: string) {
  const list = await rpc(app, token, "tools/list");
  expect(list.status).toBe(200);
  const message = (await rpcMessage(list)) as {
    result: { tools: { name: string }[] };
  };
  return message.result.tools.map((tool) => tool.name);
}

type ItemPayload = { id: string; placements: { id: string }[] };

async function callReadTool(
  app: App,
  token: string,
  name: string,
  args: object,
) {
  const response = await rpc(app, token, "tools/call", {
    name,
    arguments: args,
  });
  expect(response.status).toBe(200);
  const { result } = (await rpcMessage(response)) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  expect(result.isError, result.content[0].text).not.toBe(true);
  return JSON.parse(result.content[0].text) as {
    items: ItemPayload[];
    collections?: { id: string }[];
    collection?: { items: ItemPayload[] };
    notFound?: string[];
  };
}

async function deniedCall(
  app: App,
  token: string,
  name: string,
  args: object,
  code: string,
) {
  const response = await rpc(app, token, "tools/call", {
    name,
    arguments: args,
  });
  expect(response.status).toBe(200);
  const message = (await rpcMessage(response)) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  expect(message.result.isError).toBe(true);
  expect(message.result.content[0].text).toContain(code);
}

it("encodes a canonical v2 grant and rejects malformed claims", () => {
  const canonical = grant([
    [otherId, [McpScope.ITEMS_SEARCH]],
    [rootId, [McpScope.COLLECTIONS_READ, McpScope.ITEMS_SEARCH]],
  ]);
  const encoded = encodeWorkosGrant(canonical);
  expect(encoded).toBe(`v2|${rootId}:sc,${otherId}:s`);
  expect(decodeWorkosGrant(encoded)).toEqual({
    collections: [
      {
        collectionId: rootId,
        scopes: [McpScope.ITEMS_SEARCH, McpScope.COLLECTIONS_READ],
      },
      { collectionId: otherId, scopes: [McpScope.ITEMS_SEARCH] },
    ],
  });

  for (const malformed of [
    "v1|src|00000000-0000-4000-8000-0000000000a1",
    `v2|${rootId}:z`,
    `v2|${rootId}:`,
    `v2|${rootId}:sq`,
    `v2|not-a-uuid:s`,
    `v2|${rootId}:s,${rootId}:r`,
    `v2|${rootId}:ss`,
    "v2|",
    "v2",
    42,
  ]) {
    expect(decodeWorkosGrant(malformed), String(malformed)).toBeNull();
  }
});

it("advertises every read tool for a full read grant and refuses writes", async () => {
  const app = await createApp();
  const token = await signAccessToken();
  expect(await toolNames(app, token)).toEqual([
    "search_items",
    "get_items_by_id",
    "get_collection_items",
    "view_collections",
  ]);

  for (const [name, args] of [
    ["create_collection", { title: "Denied write" }],
    [
      "add_item_to_collection",
      {
        collectionId: rootId,
        url: "https://example.test/denied-write",
      },
    ],
  ] as const) {
    const write = await rpc(app, token, "tools/call", {
      name,
      arguments: args,
    });
    expect(write.status).toBe(200);
    expect(await rpcMessage(write)).toMatchObject({
      result: {
        isError: true,
        content: [{ text: expect.stringContaining(`Tool ${name} not found`) }],
      },
    });
  }
});

it("registers tools from the union of the granted scopes", async () => {
  const app = await createApp();

  const searchOnly = await signAccessToken(
    {},
    { grant: grant([[rootId, [McpScope.ITEMS_SEARCH]]]) },
  );
  expect(await toolNames(app, searchOnly)).toEqual(["search_items"]);
  const deniedFetch = await rpc(app, searchOnly, "tools/call", {
    name: "get_items_by_id",
    arguments: { itemIds: ["anything"] },
  });
  expect(await rpcMessage(deniedFetch)).toMatchObject({
    result: {
      isError: true,
      content: [
        { text: expect.stringContaining("Tool get_items_by_id not found") },
      ],
    },
  });

  const collectionsOnly = await signAccessToken(
    {},
    { grant: grant([[rootId, [McpScope.COLLECTIONS_READ]]]) },
  );
  expect(await toolNames(app, collectionsOnly)).toEqual(["view_collections"]);

  const itemsOnly = await signAccessToken(
    {},
    { grant: grant([[rootId, [McpScope.ITEMS_READ]]]) },
  );
  expect(await toolNames(app, itemsOnly)).toEqual([
    "get_items_by_id",
    "get_collection_items",
  ]);

  const mixed = await signAccessToken(
    {},
    {
      grant: grant([
        [rootId, [McpScope.ITEMS_SEARCH]],
        [otherId, [McpScope.ITEMS_READ]],
      ]),
    },
  );
  expect(await toolNames(app, mixed)).toEqual([
    "search_items",
    "get_items_by_id",
    "get_collection_items",
  ]);
});

it.each([
  ["wrong issuer", { iss: "https://other.authkit.example" }],
  ["wrong audience", { aud: "https://other.example/mcp" }],
  ["expired token", { exp: 1 }],
  ["missing expiry", { exp: undefined }],
  ["different account", { sub: otherUser }],
  ["missing consent", { sid: undefined }],
  ["agent subject", { sub_profile: "ai_agent" }],
] satisfies [string, JWTPayload][])(
  "refuses %s credentials",
  async (_case, claims) => {
    const app = await createApp();
    const res = await rpc(app, await signAccessToken(claims), "tools/list");
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain(
      'error="invalid_token"',
    );
  },
);

it.each([
  ["no grant claim", null],
  ["a collection the user cannot access", grant([[foreignId, allScopes]])],
  ["no scopes", grant([[rootId, []]])],
  ["no collections", { collections: [] }],
  [
    "the same collection twice",
    grant([
      [rootId, [McpScope.ITEMS_SEARCH]],
      [rootId, [McpScope.ITEMS_READ]],
    ]),
  ],
] satisfies [string, WorkosGrant | null][])(
  "refuses a token with %s",
  async (_case, selected) => {
    const app = await createApp();
    const res = await rpc(
      app,
      await signAccessToken(
        {},
        selected ? { grant: selected, legacyV2: true } : { grant: selected },
      ),
      "tools/list",
    );
    expect(res.status).toBe(401);
  },
);

it("refuses a malformed grant claim", async () => {
  const app = await createApp();
  const res = await rpc(
    app,
    await signAccessToken({ [workosGrantClaim]: `v2|${rootId}:z` }),
    "tools/list",
  );
  expect(res.status).toBe(401);
});

it("lists a user's connections and rejects tokens after revocation", async () => {
  const app = await createApp();
  const grantId = await createStoredGrant({
    userId: demoUser,
    issuer: config.WORKOS_ISSUER,
    grant: defaultGrant,
    allowRootCreate: false,
  });
  const token = await signAccessToken({}, { storedGrantId: grantId });

  expect((await rpc(app, token, "tools/list")).status).toBe(200);

  const connections = await listUserMcpConnections(demoUser);
  expect(connections).toContainEqual(
    expect.objectContaining({
      id: grantId,
      allowRootCreate: false,
      collections: [
        expect.objectContaining({
          id: rootId,
          title: "Demo root",
          scopes: allScopes,
        }),
      ],
    }),
  );

  expect(await revokeUserMcpConnection(otherUser, grantId)).toBe(false);
  expect((await rpc(app, token, "tools/list")).status).toBe(200);

  expect(await revokeUserMcpConnection(demoUser, grantId)).toBe(true);
  expect((await rpc(app, token, "tools/list")).status).toBe(401);
  expect(
    (await listUserMcpConnections(demoUser)).some(
      (connection) => connection.id === grantId,
    ),
  ).toBe(false);
});

it("rejects an invalid bearer signature even when a working API key is present", async () => {
  const app = await createApp();
  const { key } = await createMcpApiKey(demoUser);
  const { privateKey } = await generateKeyPair("RS256");
  const token = await signAccessToken({}, { key: privateKey });
  const headers = { "X-API-Key": key };
  expect((await rpc(app, token, "tools/list", undefined, headers)).status).toBe(
    401,
  );
  const legacy = await rpc(app, "", "tools/list", undefined, {
    ...headers,
    Authorization: "",
  });
  expect(legacy.status).toBe(200);
});

it.each(["waitlist", "suspended"] as const)(
  "refuses the configured account when %s",
  async (status) => {
    const app = await createApp();
    await db.update(user).set({ status }).where(eq(user.id, demoUser));
    try {
      expect(
        (await rpc(app, await signAccessToken(), "tools/list")).status,
      ).toBe(401);
    } finally {
      await db
        .update(user)
        .set({ status: "active" })
        .where(eq(user.id, demoUser));
    }
  },
);

const demoItemId = "00000000-0000-4000-8000-000000000001";
const sharedItemId = "00000000-0000-4000-8000-000000000002";
const outsideItemId = "00000000-0000-4000-8000-000000000003";

async function seedItems() {
  const fixtures = [
    { id: demoItemId, title: "Quantum root", collectionId: rootId },
    { id: sharedItemId, title: "Quantum child", collectionId: childId },
    { id: outsideItemId, title: "Quantum elsewhere", collectionId: otherId },
  ];
  await db
    .insert(itemsTable)
    .values(
      fixtures.map(({ id, title }) => ({
        id,
        title,
        tldr: title,
        url: `https://example.test/${id}`,
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(collectionItemsTable)
    .values([
      ...fixtures.map(({ id: itemId, collectionId }) => ({
        itemId,
        collectionId,
      })),
      { itemId: sharedItemId, collectionId: otherId },
    ])
    .onConflictDoNothing();
}

it("advertises all six tools only with all five scopes", async () => {
  const app = await createApp();
  const token = await signAccessToken(
    {},
    {
      grant: grant([
        [
          rootId,
          [...allScopes, McpScope.ITEMS_WRITE, McpScope.COLLECTIONS_WRITE],
        ],
      ]),
    },
  );
  const response = await rpc(app, token, "tools/list");
  const {
    result: { tools },
  } = (await rpcMessage(response)) as {
    result: {
      tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }>;
    };
  };
  expect(
    Object.fromEntries(
      tools.map(({ name, annotations }) => [name, annotations?.readOnlyHint]),
    ),
  ).toEqual({
    add_item_to_collection: false,
    create_collection: false,
    get_collection_items: true,
    get_items_by_id: true,
    search_items: true,
    view_collections: true,
  });
});

it("limits OAuth link saves to roots granting item writes", async () => {
  const app = await createApp();
  await seedItems();
  const token = await signAccessToken(
    {},
    {
      grant: grant([
        [rootId, [McpScope.ITEMS_WRITE]],
        [otherId, [McpScope.ITEMS_READ]],
      ]),
    },
  );
  const url = `https://example.test/${outsideItemId}`;
  const saved = await rpc(app, token, "tools/call", {
    name: "add_item_to_collection",
    arguments: { collectionId: childId, url },
  });
  expect(await rpcMessage(saved)).toMatchObject({
    result: {
      content: [{ text: expect.stringContaining(`"id":"${outsideItemId}"`) }],
    },
  });
  await deniedCall(
    app,
    token,
    "add_item_to_collection",
    { collectionId: otherId, url },
    "COLLECTION_NOT_FOUND",
  );
  expect(await toolNames(app, token)).not.toContain("create_collection");
  await db
    .delete(collectionItemsTable)
    .where(
      and(
        eq(collectionItemsTable.collectionId, childId),
        eq(collectionItemsTable.itemId, outsideItemId),
      ),
    );
});

it("lets the creating consent list and use the new root, with live role and scope checks", async () => {
  const app = await createApp();
  const writeParentId = "00000000-0000-4000-8000-0000000000a5";
  await db
    .insert(collectionsTable)
    .values({ id: writeParentId, title: "OAuth write parent" });
  await db
    .insert(userCollectionsTable)
    .values({ userId: demoUser, collectionId: writeParentId, role: "owner" });
  const token = await signAccessToken(
    {},
    {
      allowRootCreate: true,
      grant: grant([
        [
          writeParentId,
          [McpScope.COLLECTIONS_WRITE, McpScope.COLLECTIONS_READ],
        ],
        [otherId, [McpScope.COLLECTIONS_READ]],
      ]),
    },
  );
  const child = await rpc(app, token, "tools/call", {
    name: "create_collection",
    arguments: { title: "OAuth child", parentId: writeParentId },
  });
  expect(await rpcMessage(child)).toMatchObject({
    result: { content: [{ text: expect.stringContaining('"success":true') }] },
  });
  await deniedCall(
    app,
    token,
    "create_collection",
    { title: "Denied OAuth child", parentId: otherId },
    "COLLECTION_NOT_FOUND",
  );

  const created = await rpc(app, token, "tools/call", {
    name: "create_collection",
    arguments: { title: "New OAuth root" },
  });
  const { result } = (await rpcMessage(created)) as {
    result: { content: { text: string }[] };
  };
  const { collection } = JSON.parse(result.content[0].text);
  expect(collection).toMatchObject({ title: "New OAuth root", parentId: null });
  const visible = await callReadTool(app, token, "view_collections", {});
  expect(visible.collections?.map((entry) => entry.id)).toContain(
    collection.id,
  );
  const newChild = await rpc(app, token, "tools/call", {
    name: "create_collection",
    arguments: { title: "Child under new root", parentId: collection.id },
  });
  const { result: childResult } = (await rpcMessage(newChild)) as {
    result: { content: { text: string }[] };
  };
  const newChildId = JSON.parse(childResult.content[0].text).collection.id;
  expect(
    (await callReadTool(app, token, "view_collections", {})).collections,
  ).toContainEqual(
    expect.objectContaining({ id: newChildId, parentId: collection.id }),
  );
  expect(await toolNames(app, token)).not.toContain("add_item_to_collection");

  const differentConsent = await signAccessToken(
    { sid: "other-consent" },
    {
      grant: grant([
        [
          writeParentId,
          [McpScope.COLLECTIONS_WRITE, McpScope.COLLECTIONS_READ],
        ],
      ]),
    },
  );
  expect(
    (await callReadTool(app, differentConsent, "view_collections", {}))
      .collections,
  ).not.toContainEqual(expect.objectContaining({ id: collection.id }));
  await deniedCall(
    app,
    differentConsent,
    "create_collection",
    { title: "Wrong consent", parentId: collection.id },
    "COLLECTION_NOT_FOUND",
  );

  const membership = and(
    eq(userCollectionsTable.userId, demoUser),
    eq(userCollectionsTable.collectionId, writeParentId),
  );
  await db
    .update(userCollectionsTable)
    .set({ role: "member" })
    .where(membership);
  try {
    await deniedCall(
      app,
      token,
      "create_collection",
      { title: "Denied after downgrade", parentId: writeParentId },
      "FORBIDDEN",
    );
  } finally {
    await db
      .update(userCollectionsTable)
      .set({ role: "owner" })
      .where(membership);
  }
});

it("saves without the enrichment provider and immediately fetches the same item across placements", async () => {
  const app = await createApp();
  const scopes = [
    McpScope.ITEMS_WRITE,
    McpScope.ITEMS_READ,
    McpScope.COLLECTIONS_WRITE,
  ];
  const token = await signAccessToken(
    {},
    {
      allowRootCreate: true,
      grant: grant([[rootId, scopes]]),
    },
  );

  async function save(collectionId: string) {
    const response = await rpc(app, token, "tools/call", {
      name: "add_item_to_collection",
      arguments: { collectionId, url: fallbackItemUrl },
    });
    const { result } = (await rpcMessage(response)) as {
      result: { isError?: boolean; content: { text: string }[] };
    };
    expect(result.isError, result.content[0].text).not.toBe(true);
    return JSON.parse(result.content[0].text) as {
      alreadyExisted: boolean;
      item: ItemPayload;
    };
  }

  async function createRoot(title: string): Promise<string> {
    const response = await rpc(app, token, "tools/call", {
      name: "create_collection",
      arguments: { title },
    });
    const { result } = (await rpcMessage(response)) as {
      result: { isError?: boolean; content: { text: string }[] };
    };
    expect(result.isError, result.content[0].text).not.toBe(true);
    return JSON.parse(result.content[0].text).collection.id;
  }

  const firstRoot = await createRoot("First save destination");
  const secondRoot = await createRoot("Second save destination");
  const first = await save(firstRoot);
  expect(first.alreadyExisted).toBe(false);
  expect(first.item).toMatchObject({
    title: "MCP write fallback",
    tldr: "Page metadata remains available",
  });
  const initial = await callReadTool(app, token, "get_items_by_id", {
    itemIds: [first.item.id],
  });
  expect(initial.items.map(({ id }) => id)).toEqual([first.item.id]);
  const second = await save(secondRoot);
  const retry = await save(secondRoot);
  expect(
    [second, retry].map(({ item, alreadyExisted }) => [
      item.id,
      alreadyExisted,
    ]),
  ).toEqual([
    [first.item.id, true],
    [first.item.id, true],
  ]);
  const updated = await callReadTool(app, token, "get_items_by_id", {
    itemIds: [first.item.id],
  });
  expect(updated.items[0].placements.map(({ id }) => id).sort()).toEqual(
    [firstRoot, secondRoot].sort(),
  );
});

it("searches, fetches and browses only the granted root and its children", async () => {
  await seedItems();
  const app = await createApp();
  const token = await signAccessToken();

  const { items } = await callReadTool(app, token, "search_items", {
    query: "quantum",
  });
  expect(items.map(({ id }) => id).sort()).toEqual([demoItemId, sharedItemId]);
  expect(
    items.find(({ id }) => id === sharedItemId)?.placements.map(({ id }) => id),
  ).toEqual([childId]);

  const itemIds = [...items.map(({ id }) => id).sort(), outsideItemId];
  const fetched = await callReadTool(app, token, "get_items_by_id", {
    itemIds,
  });
  expect(fetched.items.map(({ id }) => id)).toEqual([demoItemId, sharedItemId]);
  expect(fetched.items[0]).toMatchObject({
    url: `https://example.test/${demoItemId}`,
  });
  expect(fetched.items[1].placements.map(({ id }) => id)).toEqual([childId]);
  expect(fetched.notFound).toEqual([outsideItemId]);

  const collections = await callReadTool(app, token, "view_collections", {});
  expect(collections.collections?.map(({ id }) => id).sort()).toEqual([
    rootId,
    childId,
  ]);

  const rootItems = await callReadTool(app, token, "get_collection_items", {
    collectionId: rootId,
  });
  expect(rootItems.collection?.items.map(({ id }) => id).sort()).toEqual([
    demoItemId,
    sharedItemId,
  ]);

  await deniedCall(
    app,
    token,
    "get_collection_items",
    { collectionId: otherId },
    "COLLECTION_NOT_FOUND",
  );

  await db
    .delete(userCollectionsTable)
    .where(
      and(
        eq(userCollectionsTable.userId, demoUser),
        eq(userCollectionsTable.collectionId, rootId),
      ),
    );
  expect((await rpc(app, token, "tools/list")).status).toBe(401);

  // Restore the membership for the per-collection tests that follow.
  await db
    .insert(userCollectionsTable)
    .values({ userId: demoUser, collectionId: rootId, role: "owner" })
    .onConflictDoNothing();
});

it("enforces different read scopes on different collections", async () => {
  await seedItems();
  const app = await createApp();
  const token = await signAccessToken(
    {},
    {
      grant: grant([
        [rootId, [McpScope.ITEMS_SEARCH]],
        [otherId, [McpScope.ITEMS_READ]],
      ]),
    },
  );

  expect(await toolNames(app, token)).toEqual([
    "search_items",
    "get_items_by_id",
    "get_collection_items",
  ]);

  // Search is limited to the root that grants it; the shared item's placement
  // in `otherId` is not revealed because that root only grants item reads.
  const { items } = await callReadTool(app, token, "search_items", {
    query: "quantum",
  });
  expect(items.map(({ id }) => id).sort()).toEqual([demoItemId, sharedItemId]);
  expect(
    items.find(({ id }) => id === sharedItemId)?.placements.map(({ id }) => id),
  ).toEqual([childId]);

  // Item reads are limited to `otherId`: the root item is not found, and the
  // shared item's placement is only `otherId`.
  const fetched = await callReadTool(app, token, "get_items_by_id", {
    itemIds: [demoItemId, sharedItemId, outsideItemId],
  });
  expect(fetched.items.map(({ id }) => id)).toEqual([
    sharedItemId,
    outsideItemId,
  ]);
  expect(fetched.items[0].placements.map(({ id }) => id)).toEqual([otherId]);
  expect(fetched.items[1].placements.map(({ id }) => id)).toEqual([otherId]);
  expect(fetched.notFound).toEqual([demoItemId]);

  await deniedCall(
    app,
    token,
    "get_collection_items",
    { collectionId: rootId },
    "COLLECTION_NOT_FOUND",
  );
  const otherItems = await callReadTool(app, token, "get_collection_items", {
    collectionId: otherId,
  });
  expect(otherItems.collection?.items.map(({ id }) => id).sort()).toEqual([
    sharedItemId,
    outsideItemId,
  ]);
});

it("lists a collection with browse access but does not expose its items", async () => {
  await seedItems();
  const app = await createApp();
  const token = await signAccessToken(
    {},
    {
      grant: grant([
        [rootId, [McpScope.COLLECTIONS_READ]],
        [otherId, [McpScope.ITEMS_READ]],
      ]),
    },
  );

  expect(await toolNames(app, token)).toEqual([
    "get_items_by_id",
    "get_collection_items",
    "view_collections",
  ]);

  const listed = await callReadTool(app, token, "view_collections", {});
  expect(listed.collections?.map(({ id }) => id).sort()).toEqual([
    rootId,
    childId,
  ]);

  await deniedCall(
    app,
    token,
    "get_collection_items",
    { collectionId: rootId },
    "COLLECTION_NOT_FOUND",
  );

  const otherItems = await callReadTool(app, token, "get_collection_items", {
    collectionId: otherId,
  });
  expect(otherItems.collection?.items.map(({ id }) => id).sort()).toEqual([
    sharedItemId,
    outsideItemId,
  ]);
});
