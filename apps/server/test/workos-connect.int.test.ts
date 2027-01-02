import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { TestHelpers } from "better-auth/plugins";
import { createApp, type App } from "~/app";
import { auth } from "~/lib/auth";
import { db } from "~/db/client";
import {
  account,
  collectionsTable,
  mcpOauthGrants,
  user,
  userCollectionsTable,
} from "~/db/schema";
import { SignJWT } from "jose";
import { eq } from "drizzle-orm";
import { decodeWorkosGrantClaim, workosGrantClaim } from "~/mcp/workos-consent";
import { McpScope } from "~/mcp/scopes";

const staging = vi.hoisted(() => {
  const value = {
    WORKOS_API_KEY: "sk_test_connect_fixture",
    WORKOS_ISSUER: "https://dex-connect-test.authkit.example",
    MCP_RESOURCE_URL: "https://dex-connect-test.example/mcp",
    FRONTEND_URL: "http://localhost:5173",
    WAITLIST_ENABLED: "true",
    GMAIL_USER: "test@example.test",
    GOOGLE_APP_PASSWORD: "test-app-password",
    GRIST_API_KEY: "test-grist-key",
    GRIST_DOC_ID: "test-doc-id",
    GRIST_TABLE_ID: "test-table-id",
    GRIST_AUTH_TOKEN: "test-webhook-token",
  };
  for (const [key, val] of Object.entries(value)) vi.stubEnv(key, val);
  return value;
});

const connectedUser = "demo-workos-connect";
const otherUser = "another-workos-connect";
const rootId = "00000000-0000-4000-8000-0000000000b1";
const otherRootId = "00000000-0000-4000-8000-0000000000b2";
const allScopes = [
  McpScope.ITEMS_SEARCH,
  McpScope.ITEMS_READ,
  McpScope.COLLECTIONS_READ,
];

const requestId = "ext_auth_01J3X4Y5Z6A7B8C9D0E1F2G3H4";
const completionUri = `${staging.WORKOS_ISSUER}/oauth/authorize/complete?state=workos-state`;
const externalCallbackUri = `${staging.WORKOS_ISSUER}/oauth2/external/callback`;

function connect(
  app: App,
  body: object,
  headers: Headers | Record<string, string> = {},
) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set("Origin", staging.FRONTEND_URL);
  requestHeaders.set("Content-Type", "application/json");
  return app.request("/api/mcp/connect", {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify(body),
  });
}

function cookieHeader(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function signedIn(userId: string) {
  const { test } = (await auth.$context) as { test: TestHelpers };
  return test.login({ userId });
}

function completionBody() {
  return {
    external_auth_id: requestId,
    user: { id: connectedUser, email: "workos-connect@example.test" },
    user_consent_options: [
      {
        claim: workosGrantClaim,
        type: "enum",
        label: "DEX access",
        choices: [
          {
            value: expect.stringMatching(/^v3\|[0-9a-f-]{36}$/i),
            label: expect.stringContaining("1 collection"),
          },
        ],
      },
    ],
  };
}

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

beforeAll(async () => {
  await db.insert(user).values([
    {
      id: connectedUser,
      name: "WorkOS demo",
      email: "workos-connect@example.test",
      emailVerified: true,
      status: "active",
    },
    {
      id: otherUser,
      name: "Another account",
      email: "another-connect@example.test",
      emailVerified: true,
      status: "active",
    },
  ]);
  await db.insert(account).values({
    id: "test-google-account",
    accountId: "google-demo-subject",
    providerId: "google",
    userId: connectedUser,
  });
  await db.insert(collectionsTable).values([
    { id: rootId, title: "Connect root" },
    { id: otherRootId, title: "Other connect root" },
  ]);
  await db.insert(userCollectionsTable).values([
    { userId: connectedUser, collectionId: rootId, role: "owner" },
    { userId: otherUser, collectionId: otherRootId, role: "owner" },
  ]);
});

it("lists grantable collections for the signed-in active user", async () => {
  const app = await createApp();
  const { headers } = await signedIn(connectedUser);

  const unauthenticated = await app.request("/api/mcp/connect", {
    headers: {
      Cookie: cookieHeader(await connect(app, { externalAuthId: requestId })),
    },
  });
  expect(unauthenticated.status).toBe(401);

  const started = await connect(app, { externalAuthId: requestId });
  const cookie = cookieHeader(started);
  const noPending = await app.request("/api/mcp/connect", { headers });
  expect(noPending.status).toBe(400);

  const optionsHeaders = new Headers(headers);
  optionsHeaders.append("Cookie", cookie);
  const options = await app.request("/api/mcp/connect", {
    headers: optionsHeaders,
  });
  expect(options.status).toBe(200);
  expect(await options.json()).toEqual({
    user: { email: "workos-connect@example.test" },
    collections: [
      {
        id: rootId,
        title: "Connect root",
        role: "owner",
        isShared: false,
        canGrant: true,
      },
    ],
    scopes: [
      {
        id: McpScope.ITEMS_SEARCH,
        label: "Search items",
        description: "Find items in this collection.",
        write: false,
      },
      {
        id: McpScope.ITEMS_READ,
        label: "Read item details",
        description: "See this collection's items and fetch items by ID.",
        write: false,
      },
      {
        id: McpScope.COLLECTIONS_READ,
        label: "Browse collections",
        description: "List this collection and its sub-collections.",
        write: false,
      },
      {
        id: McpScope.ITEMS_WRITE,
        label: "Add items",
        description: "Add or link items into this collection.",
        write: true,
      },
      {
        id: McpScope.COLLECTIONS_WRITE,
        label: "Create collections",
        description:
          "Create sub-collections under this collection. Also required to create new top-level collections from the connection.",
        write: true,
      },
    ],
  });
});

it.each([completionUri, externalCallbackUri])(
  "completes the connection in the browser that started it (%s)",
  async (redirectUri) => {
    const app = await createApp();
    const { headers } = await signedIn(connectedUser);

    const completion = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.workos.com/authkit/oauth2/complete");
      expect(JSON.parse(String(init.body))).toMatchObject(completionBody());
      return Response.json({ redirect_uri: redirectUri });
    });
    vi.stubGlobal("fetch", completion);

    const started = await connect(app, { externalAuthId: requestId });
    expect(started.status).toBe(204);
    const cookie = cookieHeader(started);
    expect(started.headers.getSetCookie()[0]).not.toContain(requestId);

    const body = {
      collections: [{ id: rootId, scopes: allScopes }],
    };
    expect((await connect(app, body)).status).toBe(401);
    expect((await connect(app, body, headers)).status).toBe(400);
    expect(completion).not.toHaveBeenCalled();

    headers.append("Cookie", cookie);
    const resumed = await connect(app, body, headers);
    expect(resumed.status).toBe(200);
    expect(await resumed.json()).toEqual({ redirectUri });
    expect(completion).toHaveBeenCalledTimes(1);
    expect((await connect(app, body, headers)).status).toBe(400);
  },
);

it("drops a selection the user cannot grant", async () => {
  const app = await createApp();
  const { headers } = await signedIn(connectedUser);
  const completion = vi.fn(async () =>
    Response.json({ redirect_uri: completionUri }),
  );
  vi.stubGlobal("fetch", completion);

  const started = await connect(app, { externalAuthId: requestId });
  headers.append("Cookie", cookieHeader(started));

  expect(
    (
      await connect(
        app,
        {
          collections: [{ id: otherRootId, scopes: allScopes }],
        },
        headers,
      )
    ).status,
  ).toBe(400);
  expect(
    (await connect(app, { collections: [{ id: rootId, scopes: [] }] }, headers))
      .status,
  ).toBe(400);
  expect(
    (
      await connect(
        app,
        {
          collections: [{ id: rootId, scopes: ["admin:everything"] }],
        },
        headers,
      )
    ).status,
  ).toBe(400);
  expect(completion).not.toHaveBeenCalled();
});

it("only persists root creation when collections:write is granted", async () => {
  const app = await createApp();
  const { headers } = await signedIn(connectedUser);
  let capturedBody: Record<string, unknown> = {};
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    capturedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
    return Response.json({ redirect_uri: completionUri });
  });

  const started = await connect(app, { externalAuthId: requestId });
  headers.append("Cookie", cookieHeader(started));
  const response = await connect(
    app,
    {
      collections: [{ id: rootId, scopes: allScopes }],
      allowRootCreate: true,
    },
    headers,
  );
  expect(response.status).toBe(200);

  const options = capturedBody.user_consent_options as Array<{
    choices: Array<{ value: string; label: string }>;
  }>;
  const claim = decodeWorkosGrantClaim(options[0].choices[0].value);
  expect(claim?.kind).toBe("v3");
  if (claim?.kind !== "v3") throw new Error("expected a v3 grant");
  const [stored] = await db
    .select({ allowRootCreate: mcpOauthGrants.allowRootCreate })
    .from(mcpOauthGrants)
    .where(eq(mcpOauthGrants.id, claim.grantId));
  expect(stored?.allowRootCreate).toBe(false);
  expect(options[0].choices[0].label).toBe(
    "Allow read-only access to 1 collection",
  );
});

it("lets any active user with their own collection connect", async () => {
  const app = await createApp();
  const { headers } = await signedIn(otherUser);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.workos.com/authkit/oauth2/complete");
    expect(JSON.parse(String(init.body))).toMatchObject({
      user: { id: otherUser, email: "another-connect@example.test" },
    });
    return Response.json({ redirect_uri: completionUri });
  });

  const started = await connect(app, { externalAuthId: requestId });
  headers.append("Cookie", cookieHeader(started));
  const resumed = await connect(
    app,
    { collections: [{ id: otherRootId, scopes: allScopes }] },
    headers,
  );
  expect(resumed.status).toBe(200);
});

it.each(["waitlist", "suspended"] as const)(
  "refuses to list collections when the account is %s",
  async (status) => {
    const app = await createApp();
    const { headers } = await signedIn(connectedUser);
    const started = await connect(app, { externalAuthId: requestId });
    headers.append("Cookie", cookieHeader(started));

    await db.update(user).set({ status }).where(eq(user.id, connectedUser));
    try {
      const res = await app.request("/api/mcp/connect", { headers });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        error: "Your DEX account is not active",
      });
    } finally {
      await db
        .update(user)
        .set({ status: "active" })
        .where(eq(user.id, connectedUser));
    }
  },
);

it("returns through Better Auth to WorkOS after Google and keeps the ordinary dashboard callback", async () => {
  const idToken = await new SignJWT({
    sub: "google-demo-subject",
    email: "workos-connect@example.test",
    email_verified: true,
    name: "WorkOS demo",
  })
    .setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode("test-google-id-token-fixture-key"));
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0]) => {
    switch (String(input)) {
      case "https://oauth2.googleapis.com/token":
        return Response.json({
          access_token: "google-token-fixture",
          id_token: idToken,
        });
      case "https://api.workos.com/authkit/oauth2/complete":
        return Response.json({ redirect_uri: completionUri });
      default:
        throw new Error("Unexpected outbound request");
    }
  });
  const app = await createApp();
  const started = await connect(app, { externalAuthId: requestId });
  const returnTo = `${staging.FRONTEND_URL}/connect/mcp?resume=1`;
  const callback = await googleSignIn(app, returnTo);
  expect(callback.headers.get("Location")).toBe(returnTo);

  const resumed = await app.request("/api/mcp/connect", {
    headers: {
      Cookie: `${cookieHeader(started)}; ${cookieHeader(callback)}`,
    },
  });
  expect(resumed.status).toBe(200);
  const body = (await resumed.json()) as { collections: unknown[] };
  expect(body.collections).toHaveLength(1);

  const dashboard = `${staging.FRONTEND_URL}/dashboard`;
  const login = await googleSignIn(app, dashboard);
  expect(login.headers.get("Location")).toBe(dashboard);
});

async function googleSignIn(app: App, returnTo: string) {
  const res = await app.request("/api/auth/sign-in/social", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: staging.FRONTEND_URL,
    },
    body: JSON.stringify({ provider: "google", callbackURL: returnTo }),
  });
  expect(res.status).toBe(200);
  const { url } = (await res.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  return app.request(
    `/api/auth/callback/google?code=fixture-code&state=${state}`,
    {
      headers: { Cookie: cookieHeader(res) },
    },
  );
}

it("rejects foreign initiation and cross-origin completion redirects", async () => {
  const app = await createApp();
  const foreign = await app.request("/api/mcp/connect", {
    method: "POST",
    headers: {
      Origin: "https://other.example",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ externalAuthId: requestId }),
  });
  expect(foreign.status).toBe(403);
  expect(foreign.headers.get("Set-Cookie")).toBeNull();

  vi.stubGlobal("fetch", async () =>
    Response.json({
      redirect_uri:
        "https://other.example/oauth/authorize/complete?state=workos-state",
    }),
  );
  const started = await connect(app, { externalAuthId: requestId });
  const { headers } = await signedIn(connectedUser);
  headers.append("Cookie", cookieHeader(started));
  const completion = await connect(
    app,
    { collections: [{ id: rootId, scopes: allScopes }] },
    headers,
  );
  expect(completion.status).toBe(502);
  expect(await completion.json()).toEqual({
    error: "WorkOS could not complete the connection",
  });
});
