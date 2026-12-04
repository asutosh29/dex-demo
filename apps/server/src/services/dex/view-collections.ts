import { z } from "zod";
import { accessibleCollections, type AccessibleCollection } from "./access";
import type { ReadOperationActor } from "./actor";
import { ok, type OperationResult } from "./result";

export const viewCollectionsTool = {
  name: "view_collections",
  description: "View the list of collections you have access to",
  inputSchema: z.object({}),
};

/**
 * Every collection the actor can see, flat, as `{ id, title, parentId }`:
 * roots first, then their sub-collections. For a signed-in user that is
 * every root they're a member of; for an API key, those in its scope.
 */
export async function viewCollections(
  actor: ReadOperationActor,
  rootFilter?: string[],
): Promise<OperationResult<{ collections: AccessibleCollection[] }>> {
  return ok({ collections: await accessibleCollections(actor, rootFilter) });
}
