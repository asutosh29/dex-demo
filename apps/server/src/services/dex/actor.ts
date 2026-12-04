import type { ApiKeyActor } from "~/services/rbac/types";
import type { McpReadScope } from "~/services/rbac/helpers";

/**
 * Who a Dex operation runs as.
 * - `user`: a signed-in user (the chat agent). Collection-level permissions
 *   are checked by the services through `getActor`/`assertCan`.
 * - `api_key`: an MCP API key, carrying its mode and collection scope.
 */
export type OperationUserActor = { type: "user"; userId: string };
export type OperationActor = OperationUserActor | ApiKeyActor;
export type ScopedReadActor = {
  type: "oauth";
  userId: string;
  /** Root collections this connection may read, resolved from its grant. */
  collectionIds: string[];
  /** Read scopes the user approved when connecting. */
  scopes: McpReadScope[];
};
export type ReadOperationActor = OperationActor | ScopedReadActor;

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
  actor: ReadOperationActor,
): string[] | undefined {
  if (actor.type === "oauth") return actor.collectionIds;
  return collectionScope(actor)?.map((c) => c.id);
}
