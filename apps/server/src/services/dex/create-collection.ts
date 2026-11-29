import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { Action, can } from "~/services/rbac";
import { denyOutsideScope, type OperationActor } from "./actor";
import { fail, ok } from "./result";

/**
 * Each surface (agent, MCP) supplies its own model-visible description and
 * `parentId` text through this factory; the operation itself is shared.
 */
export function createCollectionTool(text: {
  description: string;
  parentIdDescription: string;
}) {
  return {
    name: "create_collection",
    description: text.description,
    inputSchema: z.object({
      title: z.string().min(1).describe("Title of the new collection"),
      parentId: z.string().optional().describe(text.parentIdDescription),
    }),
  };
}

const inputSchema = createCollectionTool({
  description: "",
  parentIdDescription: "",
}).inputSchema;

export type CreateCollectionInput = z.infer<typeof inputSchema>;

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
    if (parentId) {
      const denied = denyOutsideScope(
        actor,
        parentId,
        "Permission denied: You don't have access to the parent collection",
        { parentId },
      );
      if (denied) return denied;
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
