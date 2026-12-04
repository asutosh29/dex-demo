import { canManageApiKeyAccess, type Role } from "~/services/rbac";
import { collectionService } from "~/services/collection.service";
import {
  isMcpScope,
  isMcpWriteScope,
  McpScope,
  McpScopes,
  type McpScope as McpScopeValue,
} from "./scopes";

/** The single signed claim that carries the grant chosen on DEX. */
export const workosGrantClaim = "urn:dex:mcp:grant";

const grantVersion = "v2";
export const maxWorkosGrantCollections = 25;
const maxEncodedLength = 4096;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const scopeLetters: Record<McpScopeValue, string> = {
  [McpScope.ITEMS_SEARCH]: "s",
  [McpScope.ITEMS_READ]: "r",
  [McpScope.COLLECTIONS_READ]: "c",
  [McpScope.ITEMS_WRITE]: "w",
  [McpScope.COLLECTIONS_WRITE]: "m",
};

const letterScopes: Record<string, McpScopeValue> = {
  s: McpScope.ITEMS_SEARCH,
  r: McpScope.ITEMS_READ,
  c: McpScope.COLLECTIONS_READ,
  w: McpScope.ITEMS_WRITE,
  m: McpScope.COLLECTIONS_WRITE,
};

export type CollectionGrant = {
  collectionId: string;
  scopes: McpScopeValue[];
};

export type WorkosGrant = {
  collections: CollectionGrant[];
};

/** One row of the connection grid, before validation. */
export type WorkosGrantSelection = {
  id: string;
  scopes: string[];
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

/** Canonical scope order, keeping only the requested valid scopes. */
function canonicalScopeIds(ids: string[]): McpScopeValue[] {
  return McpScopes.map((scope) => scope.id).filter((id) => ids.includes(id));
}

function toLetters(scopes: McpScopeValue[]): string {
  return McpScopes.map((scope) => scope.id)
    .filter((id) => scopes.includes(id))
    .map((id) => scopeLetters[id])
    .join("");
}

/**
 * Validates the grid's selection against the user's current collections and
 * returns a canonical grant (rows sorted by id, scopes in canonical order).
 */
export function validateWorkosGrantSelection(
  collections: WorkosUserCollection[],
  selection: WorkosGrantSelection[],
): WorkosGrant | null {
  if (selection.length === 0 || selection.length > maxWorkosGrantCollections) {
    return null;
  }
  if (new Set(selection.map((row) => row.id)).size !== selection.length) {
    return null;
  }

  const grantable = new Set(
    collections.filter((collection) => collection.canGrant).map((c) => c.id),
  );
  const rows: CollectionGrant[] = [];
  for (const row of selection) {
    if (!uuidPattern.test(row.id) || !grantable.has(row.id)) return null;
    if (
      row.scopes.length === 0 ||
      new Set(row.scopes).size !== row.scopes.length
    ) {
      return null;
    }
    if (!row.scopes.every(isMcpScope)) return null;
    rows.push({ collectionId: row.id, scopes: canonicalScopeIds(row.scopes) });
  }

  return {
    collections: rows.sort((a, b) =>
      a.collectionId.localeCompare(b.collectionId),
    ),
  };
}

/** A grant is usable only while the user is still a member of every root. */
export function workosGrantIsAccessible(
  collections: WorkosUserCollection[],
  grant: WorkosGrant,
): boolean {
  const memberOf = new Set(collections.map((collection) => collection.id));
  return (
    grant.collections.length > 0 &&
    grant.collections.length <= maxWorkosGrantCollections &&
    grant.collections.every(
      (row) =>
        row.scopes.length > 0 &&
        new Set(row.scopes).size === row.scopes.length &&
        row.scopes.every(isMcpScope) &&
        uuidPattern.test(row.collectionId) &&
        memberOf.has(row.collectionId),
    )
  );
}

export function encodeWorkosGrant(grant: WorkosGrant): string {
  const rows = [...grant.collections]
    .sort((a, b) => a.collectionId.localeCompare(b.collectionId))
    .map((row) => `${row.collectionId}:${toLetters(row.scopes)}`);
  return `${grantVersion}|${rows.join(",")}`;
}

export function decodeWorkosGrant(value: unknown): WorkosGrant | null {
  if (typeof value !== "string" || value.length > maxEncodedLength) return null;
  const parts = value.split("|");
  if (parts.length !== 2) return null;
  const [version, body] = parts;
  if (version !== grantVersion || !body) return null;

  const rows = body.split(",");
  if (rows.length === 0 || rows.length > maxWorkosGrantCollections) return null;

  const seen = new Set<string>();
  const collections: CollectionGrant[] = [];
  for (const row of rows) {
    const fields = row.split(":");
    if (fields.length !== 2) return null;
    const [collectionId, letters] = fields;
    if (!uuidPattern.test(collectionId) || seen.has(collectionId)) return null;
    seen.add(collectionId);

    if (!letters) return null;
    const decoded = [...letters].map((letter) => letterScopes[letter]);
    if (
      decoded.some((scope) => scope === undefined) ||
      new Set(decoded).size !== decoded.length
    ) {
      return null;
    }

    collections.push({
      collectionId,
      scopes: canonicalScopeIds(decoded as McpScopeValue[]),
    });
  }

  collections.sort((a, b) => a.collectionId.localeCompare(b.collectionId));
  return { collections };
}

/**
 * WorkOS renders this one option on its confirmation screen. The value is the
 * signed grant; the label summarizes what the user approved.
 */
export function buildWorkosGrantOption(
  grant: WorkosGrant,
): WorkosConsentOption {
  const count = grant.collections.length;
  const hasWrite = grant.collections.some((row) =>
    row.scopes.some(isMcpWriteScope),
  );
  const canCreateCollections = grant.collections.some((row) =>
    row.scopes.includes(McpScope.COLLECTIONS_WRITE),
  );
  const plural = count === 1 ? "" : "s";
  return {
    claim: workosGrantClaim,
    type: "enum",
    label: "DEX access",
    choices: [
      {
        value: encodeWorkosGrant(grant),
        label: canCreateCollections
          ? `Allow configured access to ${count} collection${plural} and creation of new root collections`
          : hasWrite
            ? `Allow configured access, including saving links, to ${count} collection${plural}`
            : `Allow read-only access to ${count} collection${plural}`,
      },
    ],
  };
}
