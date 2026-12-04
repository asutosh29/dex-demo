import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { TestHelpers } from "better-auth/plugins";
import { createApp, type App } from "~/app";
import { auth } from "~/lib/auth";
import { db } from "~/db/client";
import { account, user } from "~/db/schema";
import { SignJWT } from "jose";

const staging = vi.hoisted(() => {
  const value = {
    WORKOS_API_KEY: "sk_test_connect_fixture",
    WORKOS_ISSUER: "https://dex-connect-test.authkit.example",
    MCP_RESOURCE_URL: "https://dex-connect-test.example/mcp",
    MCP_DEMO_USER_ID: "demo-workos-connect",
    MCP_DEMO_COLLECTION_ID: "demo-workos-connect-root",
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

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

beforeAll(async () => {
  await db.insert(user).values({
    id: staging.MCP_DEMO_USER_ID,
    name: "WorkOS demo",
    email: "workos-connect@example.test",
    emailVerified: true,
    status: "active",
  });
  await db.insert(account).values({
    id: "test-google-account",
    accountId: "google-demo-subject",
    providerId: "google",
    userId: staging.MCP_DEMO_USER_ID,
  });
});

it.each([completionUri, externalCallbackUri])(
  "resumes a WorkOS transaction only in the browser that started it (%s)",
  async (redirectUri) => {
    const app = await createApp();
    const { test } = (await auth.$context) as { test: TestHelpers };
    const { headers } = await test.login({ userId: staging.MCP_DEMO_USER_ID });

    const completion = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.workos.com/authkit/oauth2/complete");
      expect(JSON.parse(String(init.body))).toEqual({
        external_auth_id: requestId,
        user: {
          id: staging.MCP_DEMO_USER_ID,
          email: "workos-connect@example.test",
        },
      });
      return Response.json({ redirect_uri: redirectUri });
    });
    vi.stubGlobal("fetch", completion);

    const started = await connect(app, { externalAuthId: requestId });
    expect(started.status).toBe(204);
    const cookie = started.headers.getSetCookie()[0];
    expect(cookie).toContain("HttpOnly");
    expect(cookie).not.toContain(requestId);

    expect(
      (await connect(app, {}, { Cookie: cookie.split(";")[0] })).status,
    ).toBe(401);
    expect((await connect(app, {}, headers)).status).toBe(400);
    expect(completion).not.toHaveBeenCalled();

    headers.append("Cookie", cookie.split(";")[0]);
    const resumed = await connect(app, {}, headers);
    expect(resumed.status).toBe(200);
    expect(await resumed.json()).toEqual({ redirectUri });
    expect((await connect(app, {}, headers)).status).toBe(400);
    expect(completion).toHaveBeenCalledTimes(1);
  },
);

function cookieHeader(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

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
  const resumed = await connect(
    app,
    {},
    {
      Cookie: `${cookieHeader(started)}; ${cookieHeader(callback)}`,
    },
  );
  expect(await resumed.json()).toEqual({ redirectUri: completionUri });

  const dashboard = `${staging.FRONTEND_URL}/dashboard`;
  const login = await googleSignIn(app, dashboard);
  expect(login.headers.get("Location")).toBe(dashboard);
});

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
  const { test } = (await auth.$context) as { test: TestHelpers };
  const { headers } = await test.login({ userId: staging.MCP_DEMO_USER_ID });
  headers.append("Cookie", cookieHeader(started));
  const completion = await connect(app, {}, headers);
  expect(completion.status).toBe(502);
  expect(await completion.json()).toEqual({
    error: "WorkOS could not complete the connection",
  });
});
