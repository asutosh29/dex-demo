import type { ApiKeyActor } from "~/services/rbac/types";

/**
 * Who a Dex operation runs as.
 * - `user`: a signed-in user (the chat agent). Collection-level permissions
 *   are checked by the services through `getActor`/`assertCan`.
 * - `api_key`: an MCP API key, carrying its mode and collection scope.
 * - `oauth`: a WorkOS MCP connection, carrying the roots allowed for each
 *   opaque scope key.
 */
export type OperationUserActor = { type: "user"; userId: string };
export type OperationActor = OperationUserActor | ApiKeyActor;
export type ScopedActor = {
  type: "oauth";
  userId: string;
  connection: { issuer: string; consentId: string; grantId: string };
  /** When true, the connection may create new top-level root collections. */
  allowRootCreate: boolean;
  /**
   * Root collection IDs per scope key. The MCP layer owns the keys; the
   * Dex access helpers only receive the matching root filter.
   */
  rootsByScope: Record<string, string[]>;
};
export type AccessActor = OperationActor | ScopedActor;

export function userActor(userId: string): OperationUserActor {
  return { type: "user", userId };
}

/**
 * Root collections an API-key actor may reach, or `undefined` when the actor
 * isn't scoped (a user acting for themselves).
 * - `full_access` keys: every collection the key's user belongs to
 * - `collection_specific` keys: the collections granted to the key
 */
export function collectionScope(
  actor: OperationActor,
): Array<{ id: string; title: string }> | undefined {
  if (actor.type === "user") return undefined;
  return actor.mode === "full_access"
    ? (actor.userCollections ?? [])
    : (actor.grantedCollections ?? []);
}

/** Ids from {@link collectionScope}. */
export function collectionScopeIds(
  actor: OperationActor,
): string[] | undefined {
  return collectionScope(actor)?.map((c) => c.id);
}
