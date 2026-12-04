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
import { createMcpApiKey } from "./helpers/auth";
import { rpcMessage } from "./helpers/mcp";

const config = vi.hoisted(() => {
  const value = {
    WORKOS_API_KEY: "sk_test_fixture",
    WORKOS_ISSUER: "https://dex-test.authkit.example",
    MCP_RESOURCE_URL: "https://dex-demo.example/mcp",
    MCP_DEMO_USER_ID: "demo-oauth-user",
    MCP_DEMO_COLLECTION_ID: "demo-oauth-root",
  };
  for (const [key, val] of Object.entries(value)) vi.stubEnv(key, val);
  return value;
});

const metadataPath = "/.well-known/oauth-protected-resource/mcp";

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
      id: config.MCP_DEMO_USER_ID,
      name: "The demo account",
      email: "demo-oauth@example.test",
      status: "active",
    },
    {
      id: "other-oauth-user",
      name: "Another active account",
      email: "other-oauth@example.test",
      status: "active",
    },
  ]);
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function signAccessToken(claims: JWTPayload = {}, key?: CryptoKey) {
  return new SignJWT({
    iss: config.WORKOS_ISSUER,
    aud: config.MCP_RESOURCE_URL,
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: config.MCP_DEMO_USER_ID,
    sid: "consent_fixture",
    client_id: "https://mcp-client.example/metadata",
    scope: "openid",
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: "staging-key" })
    .sign(key ?? (await signingKeys).privateKey);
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

it("advertises only search and fetch and refuses direct write calls for a valid WorkOS access token", async () => {
  const app = await createApp();
  const token = await signAccessToken();
  const list = await rpc(app, token, "tools/list");
  expect(list.status).toBe(200);
  expect(await rpcMessage(list)).toMatchObject({
    result: {
      tools: [
        { name: "search_items", annotations: { readOnlyHint: true } },
        { name: "get_items_by_id", annotations: { readOnlyHint: true } },
      ],
    },
  });

  for (const [name, args] of [
    ["create_collection", { title: "Denied write" }],
    [
      "add_item_to_collection",
      {
        collectionId: config.MCP_DEMO_COLLECTION_ID,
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

it.each([
  ["wrong issuer", { iss: "https://other.authkit.example" }],
  ["wrong audience", { aud: "https://other.example/mcp" }],
  ["expired token", { exp: 1 }],
  ["missing expiry", { exp: undefined }],
  ["different account", { sub: "other-oauth-user" }],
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

it("rejects an invalid bearer signature even when a working API key is present", async () => {
  const app = await createApp();
  const { key } = await createMcpApiKey(config.MCP_DEMO_USER_ID);
  const { privateKey } = await generateKeyPair("RS256");
  const token = await signAccessToken({}, privateKey);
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
    await db
      .update(user)
      .set({ status })
      .where(eq(user.id, config.MCP_DEMO_USER_ID));
    try {
      expect(
        (await rpc(app, await signAccessToken(), "tools/list")).status,
      ).toBe(401);
    } finally {
      await db
        .update(user)
        .set({ status: "active" })
        .where(eq(user.id, config.MCP_DEMO_USER_ID));
    }
  },
);

it("searches and fetches within the demo root and its child while membership is active", async () => {
  const app = await createApp();
  const rootId = config.MCP_DEMO_COLLECTION_ID;
  const childId = "oauth-child";
  const otherId = "oauth-other-root";
  await db.insert(collectionsTable).values([
    { id: rootId, title: "Demo root" },
    { id: childId, title: "Demo child", parentId: rootId },
    { id: otherId, title: "Other root" },
  ]);
  await db.insert(userCollectionsTable).values([
    { userId: config.MCP_DEMO_USER_ID, collectionId: rootId },
    { userId: config.MCP_DEMO_USER_ID, collectionId: otherId },
  ]);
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
  const callReadTool = async (name: string, args: object) => {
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
      notFound?: string[];
    };
  };
  const search = () => callReadTool("search_items", { query: "quantum" });

  const { items } = await search();
  expect(items.map(({ id }) => id).sort()).toEqual([demoItemId, sharedItemId]);
  expect(
    items.find(({ id }) => id === sharedItemId)?.placements.map(({ id }) => id),
  ).toEqual([childId]);

  const itemIds = [...items.map(({ id }) => id).sort(), outsideItemId];
  const fetchItems = () => callReadTool("get_items_by_id", { itemIds });
  const fetched = await fetchItems();
  expect(fetched.items.map(({ id }) => id)).toEqual([demoItemId, sharedItemId]);
  expect(fetched.items[0]).toMatchObject({
    url: `https://example.test/${demoItemId}`,
  });
  expect(fetched.items[1].placements.map(({ id }) => id)).toEqual([childId]);
  expect(fetched.notFound).toEqual([outsideItemId]);

  await db
    .delete(userCollectionsTable)
    .where(
      and(
        eq(userCollectionsTable.userId, config.MCP_DEMO_USER_ID),
        eq(userCollectionsTable.collectionId, rootId),
      ),
    );
  expect((await search()).items).toEqual([]);
  expect(await fetchItems()).toMatchObject({ items: [], notFound: itemIds });
});
