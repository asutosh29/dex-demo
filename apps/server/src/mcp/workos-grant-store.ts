import { and, asc, desc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "~/db/client";
import {
  collectionsTable,
  mcpConnectHandoffs,
  mcpOauthGrantCollections,
  mcpOauthGrants,
} from "~/db/schema";
import type { CollectionGrant, WorkosGrant } from "./workos-consent";
import {
  filterAccessibleGrant,
  listWorkosUserCollections,
} from "./workos-consent";
import {
  isMcpScope,
  McpScope,
  McpScopes,
  type McpScope as McpScopeValue,
} from "./scopes";

export type StoredGrant = {
  id: string;
  userId: string;
  issuer: string;
  consentId: string | null;
  allowRootCreate: boolean;
};

export type UserMcpConnection = {
  id: string;
  issuer: string;
  createdAt: Date;
  allowRootCreate: boolean;
  collections: Array<{
    id: string;
    title: string;
    scopes: McpScopeValue[];
  }>;
};

export async function listUserMcpConnections(
  userId: string,
): Promise<UserMcpConnection[]> {
  const grants = await db
    .select({
      id: mcpOauthGrants.id,
      issuer: mcpOauthGrants.issuer,
      createdAt: mcpOauthGrants.createdAt,
      allowRootCreate: mcpOauthGrants.allowRootCreate,
    })
    .from(mcpOauthGrants)
    .where(
      and(eq(mcpOauthGrants.userId, userId), isNull(mcpOauthGrants.revokedAt)),
    )
    .orderBy(desc(mcpOauthGrants.createdAt));

  if (grants.length === 0) return [];

  const rows = await db
    .select({
      grantId: mcpOauthGrantCollections.grantId,
      collectionId: mcpOauthGrantCollections.collectionId,
      title: collectionsTable.title,
      scopes: mcpOauthGrantCollections.scopes,
    })
    .from(mcpOauthGrantCollections)
    .innerJoin(
      collectionsTable,
      eq(collectionsTable.id, mcpOauthGrantCollections.collectionId),
    )
    .where(
      inArray(
        mcpOauthGrantCollections.grantId,
        grants.map((grant) => grant.id),
      ),
    )
    .orderBy(asc(collectionsTable.title));

  const byGrant = new Map<string, UserMcpConnection["collections"]>();
  for (const row of rows) {
    const collections = byGrant.get(row.grantId) ?? [];
    collections.push({
      id: row.collectionId,
      title: row.title,
      scopes: row.scopes.filter(isMcpScope),
    });
    byGrant.set(row.grantId, collections);
  }

  return grants.map((grant) => ({
    ...grant,
    collections: byGrant.get(grant.id) ?? [],
  }));
}

export async function revokeUserMcpConnection(
  userId: string,
  grantId: string,
): Promise<boolean> {
  const [row] = await db
    .update(mcpOauthGrants)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(mcpOauthGrants.id, grantId),
        eq(mcpOauthGrants.userId, userId),
        isNull(mcpOauthGrants.revokedAt),
      ),
    )
    .returning({ id: mcpOauthGrants.id });
  return row !== undefined;
}

export async function createStoredGrant(input: {
  userId: string;
  issuer: string;
  grant: WorkosGrant;
  allowRootCreate: boolean;
}): Promise<string> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(mcpOauthGrants)
      .values({
        userId: input.userId,
        issuer: input.issuer,
        allowRootCreate: input.allowRootCreate,
      })
      .returning({ id: mcpOauthGrants.id });

    if (input.grant.collections.length > 0) {
      await tx.insert(mcpOauthGrantCollections).values(
        input.grant.collections.map((collection) => ({
          grantId: row.id,
          collectionId: collection.collectionId,
          scopes: collection.scopes,
        })),
      );
    }

    return row.id;
  });
}

export async function bindGrantConsent(
  grantId: string,
  userId: string,
  issuer: string,
  consentId: string,
): Promise<void> {
  await db
    .update(mcpOauthGrants)
    .set({ consentId, updatedAt: new Date() })
    .where(
      and(
        eq(mcpOauthGrants.id, grantId),
        eq(mcpOauthGrants.userId, userId),
        eq(mcpOauthGrants.issuer, issuer),
        isNull(mcpOauthGrants.consentId),
        isNull(mcpOauthGrants.revokedAt),
      ),
    );
}

export async function loadStoredGrant(
  grantId: string,
  userId: string,
  issuer: string,
): Promise<StoredGrant | null> {
  const [row] = await db
    .select({
      id: mcpOauthGrants.id,
      userId: mcpOauthGrants.userId,
      issuer: mcpOauthGrants.issuer,
      consentId: mcpOauthGrants.consentId,
      allowRootCreate: mcpOauthGrants.allowRootCreate,
    })
    .from(mcpOauthGrants)
    .where(
      and(
        eq(mcpOauthGrants.id, grantId),
        eq(mcpOauthGrants.userId, userId),
        eq(mcpOauthGrants.issuer, issuer),
        isNull(mcpOauthGrants.revokedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Drops revoked or inaccessible rows instead of failing the whole grant. */
export async function effectiveGrantCollections(
  grantId: string,
  userId: string,
): Promise<CollectionGrant[]> {
  const rows = await db
    .select({
      collectionId: mcpOauthGrantCollections.collectionId,
      scopes: mcpOauthGrantCollections.scopes,
    })
    .from(mcpOauthGrantCollections)
    .where(eq(mcpOauthGrantCollections.grantId, grantId));

  const grant: WorkosGrant = {
    collections: rows
      .map((row) => ({
        collectionId: row.collectionId,
        scopes: row.scopes.filter((scope): scope is McpScopeValue =>
          isMcpScope(scope),
        ),
      }))
      .filter((row) => row.scopes.length > 0),
  };

  const accessible = filterAccessibleGrant(
    await listWorkosUserCollections(userId),
    grant,
  );
  return accessible?.collections ?? [];
}

export function rootsByScopeFromCollections(
  collections: CollectionGrant[],
): Record<string, string[]> {
  const rootsByScope: Record<string, string[]> = {};
  for (const row of collections) {
    for (const scope of row.scopes) {
      rootsByScope[scope] ??= [];
      rootsByScope[scope].push(row.collectionId);
    }
  }
  for (const scope of Object.keys(rootsByScope)) {
    rootsByScope[scope] = [...new Set(rootsByScope[scope])].sort();
  }
  return rootsByScope;
}

/** Scopes for a root created through a grant (only collection capabilities). */
export function scopesForCreatedRoot(
  collections: CollectionGrant[],
): McpScopeValue[] {
  const scopes = new Set<McpScopeValue>();
  for (const row of collections) {
    if (!row.scopes.includes(McpScope.COLLECTIONS_WRITE)) continue;
    for (const scope of row.scopes) scopes.add(scope);
  }
  return McpScopes.map((scope) => scope.id).filter((id) => scopes.has(id));
}

export async function attachCreatedRootToGrant(
  grantId: string,
  collectionId: string,
  scopes: McpScopeValue[],
): Promise<void> {
  if (scopes.length === 0) return;
  await db
    .insert(mcpOauthGrantCollections)
    .values({ grantId, collectionId, scopes })
    .onConflictDoUpdate({
      target: [
        mcpOauthGrantCollections.grantId,
        mcpOauthGrantCollections.collectionId,
      ],
      set: { scopes },
    });
}

export async function upsertConnectHandoff(input: {
  id: string;
  externalAuthId: string;
  expiresAt: Date;
}): Promise<void> {
  await db
    .insert(mcpConnectHandoffs)
    .values({
      id: input.id,
      externalAuthId: input.externalAuthId,
      expiresAt: input.expiresAt,
      completing: false,
    })
    .onConflictDoUpdate({
      target: mcpConnectHandoffs.id,
      set: {
        externalAuthId: input.externalAuthId,
        expiresAt: input.expiresAt,
        completing: false,
      },
    });
}

export async function getConnectHandoff(id: string) {
  await db
    .delete(mcpConnectHandoffs)
    .where(lte(mcpConnectHandoffs.expiresAt, new Date()));

  const [row] = await db
    .select()
    .from(mcpConnectHandoffs)
    .where(eq(mcpConnectHandoffs.id, id))
    .limit(1);

  if (!row || row.expiresAt <= new Date()) {
    if (row)
      await db.delete(mcpConnectHandoffs).where(eq(mcpConnectHandoffs.id, id));
    return null;
  }
  return row;
}

export async function claimConnectHandoff(id: string): Promise<{
  externalAuthId: string;
} | null> {
  const [row] = await db
    .update(mcpConnectHandoffs)
    .set({ completing: true })
    .where(
      and(
        eq(mcpConnectHandoffs.id, id),
        eq(mcpConnectHandoffs.completing, false),
        gt(mcpConnectHandoffs.expiresAt, new Date()),
      ),
    )
    .returning({
      externalAuthId: mcpConnectHandoffs.externalAuthId,
    });

  return row ?? null;
}

export async function releaseConnectHandoff(id: string): Promise<void> {
  await db
    .update(mcpConnectHandoffs)
    .set({ completing: false })
    .where(eq(mcpConnectHandoffs.id, id));
}

export async function finishConnectHandoff(id: string): Promise<void> {
  await db.delete(mcpConnectHandoffs).where(eq(mcpConnectHandoffs.id, id));
}

export async function pruneConnectHandoffs(maxRows: number): Promise<void> {
  const rows = await db
    .select({ id: mcpConnectHandoffs.id })
    .from(mcpConnectHandoffs)
    .orderBy(mcpConnectHandoffs.expiresAt)
    .offset(maxRows);

  if (rows.length === 0) return;
  await db.delete(mcpConnectHandoffs).where(
    inArray(
      mcpConnectHandoffs.id,
      rows.map((row) => row.id),
    ),
  );
}

export async function countConnectHandoffs(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(mcpConnectHandoffs);
  return row?.count ?? 0;
}
