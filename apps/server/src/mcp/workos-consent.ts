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

const grantVersionV2 = "v2";
const grantVersionV3 = "v3";
/** UI selection cap for legacy JWT grants; DB-backed v3 grants have no cap. */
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
  if (selection.length === 0) {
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

/** Drop inaccessible collections; return null when nothing usable remains. */
export function filterAccessibleGrant(
  collections: WorkosUserCollection[],
  grant: WorkosGrant,
): WorkosGrant | null {
  const grantable = new Map(
    collections
      .filter((collection) => collection.canGrant)
      .map((collection) => [collection.id, collection]),
  );

  const rows: CollectionGrant[] = [];
  for (const row of grant.collections) {
    if (
      !uuidPattern.test(row.collectionId) ||
      !grantable.has(row.collectionId)
    ) {
      continue;
    }
    if (
      row.scopes.length === 0 ||
      new Set(row.scopes).size !== row.scopes.length ||
      !row.scopes.every(isMcpScope)
    ) {
      continue;
    }
    rows.push({
      collectionId: row.collectionId,
      scopes: canonicalScopeIds(row.scopes),
    });
  }

  if (rows.length === 0) return null;
  rows.sort((a, b) => a.collectionId.localeCompare(b.collectionId));
  return { collections: rows };
}

/** @deprecated Prefer {@link filterAccessibleGrant} for request-time grants. */
export function workosGrantIsAccessible(
  collections: WorkosUserCollection[],
  grant: WorkosGrant,
): boolean {
  return filterAccessibleGrant(collections, grant) !== null;
}

export function encodeWorkosGrant(grant: WorkosGrant): string {
  const rows = [...grant.collections]
    .sort((a, b) => a.collectionId.localeCompare(b.collectionId))
    .map((row) => `${row.collectionId}:${toLetters(row.scopes)}`);
  return `${grantVersionV2}|${rows.join(",")}`;
}

export function encodeWorkosGrantId(grantId: string): string {
  if (!uuidPattern.test(grantId)) {
    throw new Error("grant id must be a UUID");
  }
  return `${grantVersionV3}|${grantId}`;
}

export type WorkosGrantClaim =
  { kind: "v2"; grant: WorkosGrant } | { kind: "v3"; grantId: string };

export function decodeWorkosGrantClaim(
  value: unknown,
): WorkosGrantClaim | null {
  if (typeof value !== "string" || value.length > maxEncodedLength) return null;
  const parts = value.split("|");
  if (parts.length !== 2) return null;
  const [version, body] = parts;
  if (!body) return null;
  if (version === grantVersionV3) {
    return uuidPattern.test(body) ? { kind: "v3", grantId: body } : null;
  }
  if (version !== grantVersionV2) return null;
  const grant = decodeWorkosGrantBody(body);
  return grant ? { kind: "v2", grant } : null;
}

export function decodeWorkosGrant(value: unknown): WorkosGrant | null {
  const claim = decodeWorkosGrantClaim(value);
  return claim?.kind === "v2" ? claim.grant : null;
}

function decodeWorkosGrantBody(body: string): WorkosGrant | null {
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
export function buildWorkosGrantOption(input: {
  grantId: string;
  grant: WorkosGrant;
  allowRootCreate: boolean;
}): WorkosConsentOption {
  const { grant, grantId } = input;
  const count = grant.collections.length;
  const hasWrite = grant.collections.some((row) =>
    row.scopes.some(isMcpWriteScope),
  );
  const hasRootCreate =
    input.allowRootCreate &&
    grant.collections.some((row) =>
      row.scopes.includes(McpScope.COLLECTIONS_WRITE),
    );
  const plural = count === 1 ? "" : "s";
  return {
    claim: workosGrantClaim,
    type: "enum",
    label: "DEX access",
    choices: [
      {
        value: encodeWorkosGrantId(grantId),
        label: hasRootCreate
          ? `Allow configured access to ${count} collection${plural} and creation of new top-level collections`
          : hasWrite
            ? `Allow configured access, including saving links, to ${count} collection${plural}`
            : `Allow read-only access to ${count} collection${plural}`,
      },
    ],
  };
}
