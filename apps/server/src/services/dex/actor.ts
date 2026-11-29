import type { ApiKeyActor } from "~/services/rbac";
import { fail } from "./result";

/**
 * Who a Dex operation runs as.
 * - `user`: a signed-in user (the chat agent). Collection-level permissions
 *   are checked by the services through `getActor`/`assertCan`.
 * - `api_key`: an MCP API key, carrying its mode and collection scope.
 */
export type OperationUserActor = { type: "user"; userId: string };
export type OperationActor = OperationUserActor | ApiKeyActor;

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
export function collectionScopeIds(actor: OperationActor) {
  return collectionScope(actor)?.map((c) => c.id);
}

/**
 * `fail(message, details)` when an API-key actor's scope doesn't include
 * `collectionId` (compared by id as given); `undefined` when allowed or when
 * the actor isn't scoped.
 */
export function denyOutsideScope(
  actor: OperationActor,
  collectionId: string,
  message: string,
  details: Record<string, unknown> = { collectionId },
) {
  const scope = collectionScopeIds(actor);
  if (scope && !scope.includes(collectionId)) return fail(message, details);
  return undefined;
}
