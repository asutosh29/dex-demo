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
  encodeWorkosGrant,
  workosGrantClaim,
  type WorkosGrant,
} from "~/mcp/workos-consent";
import { McpReadScope } from "~/services/rbac";
import { createMcpApiKey } from "./helpers/auth";
import { rpcMessage } from "./helpers/mcp";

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

const allScopes = [
  McpReadScope.ITEMS_SEARCH,
  McpReadScope.ITEMS_READ,
  McpReadScope.COLLECTIONS_READ,
];

const defaultGrant: WorkosGrant = {
  collectionIds: [rootId],
  scopes: allScopes,
};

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
  options: { key?: CryptoKey; grant?: WorkosGrant | null } = {},
) {
  const grant = options.grant === undefined ? defaultGrant : options.grant;
  return new SignJWT({
    iss: config.WORKOS_ISSUER,
    aud: config.MCP_RESOURCE_URL,
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: demoUser,
    sid: "consent_fixture",
    client_id: "https://mcp-client.example/metadata",
    scope: "openid",
    ...(grant ? { [workosGrantClaim]: encodeWorkosGrant(grant) } : {}),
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
    items: { id: string; placements: { id: string }[] }[];
    collections?: { id: string }[];
    collection?: { items: { id: string; placements: { id: string }[] }[] };
    notFound?: string[];
  };
}

it("advertises every read tool for a full read grant and refuses writes", async () => {
  const app = await createApp();
  const token = await signAccessToken();
  expect(await toolNames(app, token)).toEqual([
    "search_items",
    "get_items_by_id",
    "view_collections",
    "get_collection_items",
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

it("registers only the tools covered by the granted scopes", async () => {
  const app = await createApp();

  const searchOnly = await signAccessToken(
    {},
    {
      grant: { collectionIds: [rootId], scopes: [McpReadScope.ITEMS_SEARCH] },
    },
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
    {
      grant: {
        collectionIds: [rootId],
        scopes: [McpReadScope.COLLECTIONS_READ],
      },
    },
  );
  expect(await toolNames(app, collectionsOnly)).toEqual([
    "view_collections",
    "get_collection_items",
  ]);

  const itemsOnly = await signAccessToken(
    {},
    {
      grant: { collectionIds: [rootId], scopes: [McpReadScope.ITEMS_READ] },
    },
  );
  expect(await toolNames(app, itemsOnly)).toEqual(["get_items_by_id"]);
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
  [
    "a collection the user cannot access",
    { collectionIds: [foreignId], scopes: allScopes },
  ],
  ["no scopes", { collectionIds: [rootId], scopes: [] }],
] satisfies [string, WorkosGrant | null][])(
  "refuses a token with %s",
  async (_case, grant) => {
    const app = await createApp();
    const res = await rpc(
      app,
      await signAccessToken({}, { grant }),
      "tools/list",
    );
    expect(res.status).toBe(401);
  },
);

it("refuses a malformed grant claim", async () => {
  const app = await createApp();
  const res = await rpc(
    app,
    await signAccessToken({ [workosGrantClaim]: "v1|z|demo-oauth-root" }),
    "tools/list",
  );
  expect(res.status).toBe(401);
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

it("searches, fetches and browses only the granted root and its children", async () => {
  const app = await createApp();
  const demoItemId = "00000000-0000-4000-8000-000000000001";
  const sharedItemId = "00000000-0000-4000-8000-000000000002";
  const outsideItemId = "00000000-0000-4000-8000-000000000003";
  const fixtures = [
    { id: demoItemId, title: "Quantum root", collectionId: rootId },
    { id: sharedItemId, title: "Quantum child", collectionId: childId },
    { id: outsideItemId, title: "Quantum elsewhere", collectionId: otherId },
  ];
  await db.insert(itemsTable).values(
    fixtures.map(({ id, title }) => ({
      id,
      title,
      tldr: title,
      url: `https://example.test/${id}`,
    })),
  );
  await db.insert(collectionItemsTable).values([
    ...fixtures.map(({ id: itemId, collectionId }) => ({
      itemId,
      collectionId,
    })),
    { itemId: sharedItemId, collectionId: otherId },
  ]);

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

  const denied = await rpc(app, token, "tools/call", {
    name: "get_collection_items",
    arguments: { collectionId: otherId },
  });
  expect(denied.status).toBe(200);
  const deniedMessage = (await rpcMessage(denied)) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  expect(deniedMessage.result.isError).toBe(true);
  expect(deniedMessage.result.content[0].text).toContain(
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
});
