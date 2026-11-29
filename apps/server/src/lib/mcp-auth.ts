import { db } from "~/db/client";
import { eq } from "drizzle-orm";
import {
  apikey,
  apiKeyCollectionsTable,
  collectionsTable,
  userCollectionsTable,
} from "~/db/schema";
import { ApiKeyActor, createApiKeyActor } from "~/services/rbac";
import { auth } from "./auth";
import { logger } from "~/lib/logger";

/**
 * Validate API key and return Actor for MCP server
 * Returns Actor if valid, null if invalid/expired/revoked
 */

export async function validateMcpApiKey(
  apiKeyString: string,
): Promise<ApiKeyActor | null> {
  if (!apiKeyString) {
    return null;
  }

  const { valid, error, key } = await auth.api.verifyApiKey({
    body: {
      key: apiKeyString,
    },
  });

  if (!valid || !key) {
    logger.warn({ code: error?.code }, "MCP API key rejected");
    return null;
  }

  // Get the API key record to check the mode
  const apiKeyRecord = await db.query.apikey.findFirst({
    where: eq(apikey.id, key.id),
    columns: {
      mode: true,
    },
  });

  const mode = apiKeyRecord?.mode ?? "collection_specific";

  if (mode === "full_access") {
    // For full_access mode, get all user collections with their roles
    const userCollections = await db
      .select({
        id: collectionsTable.id,
        title: collectionsTable.title,
        role: userCollectionsTable.role,
      })
      .from(userCollectionsTable)
      .innerJoin(
        collectionsTable,
        eq(userCollectionsTable.collectionId, collectionsTable.id),
      )
      .where(eq(userCollectionsTable.userId, key.referenceId));

    return createApiKeyActor(
      key.id,
      key.referenceId,
      mode,
      [],
      userCollections,
    );
  }

  // For collection_specific mode, get granted collections
  const grantedCollections = await db
    .select({
      id: collectionsTable.id,
      title: collectionsTable.title,
    })
    .from(apiKeyCollectionsTable)
    .innerJoin(
      collectionsTable,
      eq(apiKeyCollectionsTable.collectionId, collectionsTable.id),
    )
    .where(eq(apiKeyCollectionsTable.apiKeyId, key.id));

  // Build API key actor with appropriate permissions
  return createApiKeyActor(key.id, key.referenceId, mode, grantedCollections);
}
