import {
  canManageApiKeyAccess,
  isMcpReadScope,
  McpReadScope,
  McpReadScopes,
  type McpReadScope as McpReadScopeValue,
  type Role,
} from "~/services/rbac";
import { collectionService } from "~/services/collection.service";

/** The single signed claim that carries the grant chosen on DEX. */
export const workosGrantClaim = "urn:dex:mcp:grant";

const grantVersion = "v1";
const maxCollections = 50;

const scopeLetters: Record<McpReadScopeValue, string> = {
  [McpReadScope.ITEMS_SEARCH]: "s",
  [McpReadScope.ITEMS_READ]: "r",
  [McpReadScope.COLLECTIONS_READ]: "c",
};

const letterScopes: Record<string, McpReadScopeValue> = {
  s: McpReadScope.ITEMS_SEARCH,
  r: McpReadScope.ITEMS_READ,
  c: McpReadScope.COLLECTIONS_READ,
};

export type WorkosGrant = {
  collectionIds: string[];
  scopes: McpReadScopeValue[];
};

export type WorkosConsentOption = {
  claim: string;
  type: "enum";
  label: string;
  choices: Array<{ value: string; label: string }>;
};

export type WorkosUserCollection = {
  id: string;
  title: string;
  role: Role;
  isShared: boolean;
  canGrant: boolean;
};

/** The root collections a signed-in user can pick from on `/connect/mcp`. */
export async function listWorkosUserCollections(
  userId: string,
): Promise<WorkosUserCollection[]> {
  const rows = await collectionService.getUserCollections(userId);
  return rows.map((row) => {
    const isShared = Boolean(row.isShared);
    return {
      id: row.id,
      title: row.title,
      role: row.role,
      isShared,
      // The API-key form only lets admin/owner grant a shared collection.
      canGrant: !isShared || canManageApiKeyAccess(row.role),
    };
  });
}

/**
 * Validates the picker's selection against the user's current collections and
 * returns a canonical grant (sorted ids, canonical scope order).
 */
export function validateWorkosGrantSelection(
  collections: WorkosUserCollection[],
  collectionIds: string[],
  scopes: string[],
): WorkosGrant | null {
  if (collectionIds.length === 0 || collectionIds.length > maxCollections) {
    return null;
  }
  if (new Set(collectionIds).size !== collectionIds.length) return null;
  if (new Set(scopes).size !== scopes.length) return null;

  const grantable = new Set(
    collections.filter((collection) => collection.canGrant).map((c) => c.id),
  );
  if (!collectionIds.every((id) => grantable.has(id))) return null;
  if (!scopes.every(isMcpReadScope)) return null;

  const canonicalScopes = McpReadScopes.map((scope) => scope.id).filter((id) =>
    scopes.includes(id),
  );
  if (canonicalScopes.length === 0) return null;

  return {
    collectionIds: [...collectionIds].sort(),
    scopes: canonicalScopes,
  };
}

/** A grant is usable only while the user is still a member of every root. */
export function workosGrantIsAccessible(
  collections: WorkosUserCollection[],
  grant: WorkosGrant,
): boolean {
  const memberOf = new Set(collections.map((collection) => collection.id));
  return (
    grant.collectionIds.length > 0 &&
    grant.scopes.length > 0 &&
    grant.collectionIds.every((id) => memberOf.has(id))
  );
}

export function encodeWorkosGrant(grant: WorkosGrant): string {
  const letters = McpReadScopes.map((scope) => scope.id)
    .filter((id) => grant.scopes.includes(id))
    .map((id) => scopeLetters[id])
    .join("");
  return [grantVersion, letters, grant.collectionIds.join(",")].join("|");
}

export function decodeWorkosGrant(value: unknown): WorkosGrant | null {
  if (typeof value !== "string") return null;
  const parts = value.split("|");
  if (parts.length !== 3) return null;
  const [version, letters, ids] = parts;
  if (version !== grantVersion || !letters || !ids) return null;

  const decodedScopes = [...letters].map((letter) => letterScopes[letter]);
  if (
    decodedScopes.some((scope) => scope === undefined) ||
    new Set(decodedScopes).size !== decodedScopes.length
  ) {
    return null;
  }

  const collectionIds = ids.split(",").filter(Boolean);
  if (
    collectionIds.length === 0 ||
    collectionIds.length > maxCollections ||
    new Set(collectionIds).size !== collectionIds.length
  ) {
    return null;
  }

  const scopes = McpReadScopes.map((scope) => scope.id).filter((id) =>
    decodedScopes.includes(id),
  );
  if (scopes.length === 0) return null;

  return { collectionIds: [...collectionIds].sort(), scopes };
}

/**
 * WorkOS renders this one option on its confirmation screen. The value is the
 * signed grant; the label is the summary the user approves.
 */
export function buildWorkosGrantOption(
  grant: WorkosGrant,
): WorkosConsentOption {
  const count = grant.collectionIds.length;
  const readOnly = grant.scopes.length === McpReadScopes.length;
  return {
    claim: workosGrantClaim,
    type: "enum",
    label: "DEX access",
    choices: [
      {
        value: encodeWorkosGrant(grant),
        label: `Allow ${readOnly ? "read-only " : ""}access to ${count} collection${count === 1 ? "" : "s"}`,
      },
    ],
  };
}
