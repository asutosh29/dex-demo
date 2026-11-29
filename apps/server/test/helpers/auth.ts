import type { TestHelpers } from "better-auth/plugins";
import { auth } from "~/lib/auth";
import { apiKeyService } from "~/services/api-key.service";
import type { ApiKeyMode } from "~/services/rbac";

async function testHelpers(): Promise<TestHelpers> {
  const ctx = (await auth.$context) as { test?: TestHelpers };
  if (!ctx.test) {
    throw new Error("Better Auth testUtils plugin is not enabled");
  }
  return ctx.test;
}

/**
 * Creates and saves a user, then signs them in. The returned headers carry
 * the session cookie, so they can be passed straight to `app.fetch`.
 */
export async function createSignedInUser(
  overrides: { name?: string; email?: string } = {},
) {
  const test = await testHelpers();
  const user = await test.saveUser(test.createUser(overrides));
  const { headers, cookies } = await test.login({ userId: user.id });
  return { user, headers, cookies };
}

/**
 * Mints an MCP API key for `userId` through the app's API-key service (the
 * same Better Auth API-key plugin path the dashboard uses). `collectionIds`
 * grants access for `collection_specific` keys. The raw key is returned once.
 */
export async function createMcpApiKey(
  userId: string,
  {
    mode = "full_access",
    collectionIds,
    name = "test key",
  }: {
    mode?: ApiKeyMode;
    collectionIds?: string[];
    name?: string;
  } = {},
) {
  return apiKeyService.createApiKey(
    userId,
    name,
    mode,
    undefined,
    collectionIds,
  );
}
