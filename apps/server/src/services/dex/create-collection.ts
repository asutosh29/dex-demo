import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { Action, can } from "~/services/rbac";
import { collectionScopeIds, type OperationActor } from "./actor";
import { fail, ok } from "./result";

export const createCollectionTool = {
  name: "create_collection",
  description:
    "Create a new collection. Pass parentId to create a sub-collection under an existing root (one level of nesting only).",
  inputSchema: z.object({
    title: z.string().min(1).describe("Title of the new collection"),
    parentId: z
      .string()
      .optional()
      .describe(
        "Optional parent collection id. When provided, creates a sub-collection exactly one level deep under the specified parent collection.",
      ),
  }),
};

export type CreateCollectionInput = z.infer<
  typeof createCollectionTool.inputSchema
>;

/**
 * Creates a root collection owned by the actor's user, or a sub-collection
 * under `parentId`. The collection service checks the user's role on the
 * parent. API keys need `collection:create` (full_access only) and, for a
 * sub-collection, the parent among their user's collections.
 */
export async function createCollection(
  actor: OperationActor,
  { title, parentId }: CreateCollectionInput,
) {
  if (actor.type === "api_key") {
    if (!can(actor, Action.COLLECTION_CREATE)) {
      return fail(
        "Permission denied: You don't have permission to create collections",
      );
    }
    if (parentId && !collectionScopeIds(actor)?.includes(parentId)) {
      return fail(
        "Permission denied: You don't have access to the parent collection",
        { parentId },
      );
    }
  }

  const collection = await collectionService.createCollection(
    actor.userId,
    title,
    parentId,
  );

  return ok({
    success: true,
    collection: {
      id: collection.id,
      title: collection.title,
      parentId: collection.parentId,
    },
  });
}
