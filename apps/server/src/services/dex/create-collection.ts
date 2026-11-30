import { z } from "zod";
import { collectionService } from "~/services/collection.service";
import { Action, can, getActor } from "~/services/rbac";
import { assertCanAccessCollection } from "./access";
import type { OperationActor } from "./actor";
import { toolForbidden } from "./errors";
import { checkCollectionId, checkTitle, MAX_TITLE_LENGTH } from "./input";
import { ok } from "./result";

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
      title: z
        .string()
        .describe(
          `Title of the new collection: non-blank, at most ${MAX_TITLE_LENGTH} characters`,
        ),
      parentId: z.string().optional().describe(text.parentIdDescription),
    }),
  };
}

export type CreateCollectionInput = z.infer<
  ReturnType<typeof createCollectionTool>["inputSchema"]
>;

/**
 * Creates a root collection owned by the actor's user, or a sub-collection
 * under `parentId`, which must be a collection the actor can see and whose
 * root their role lets them update. API keys need `collection:create`
 * (full_access only).
 */
export async function createCollection(
  actor: OperationActor,
  input: CreateCollectionInput,
) {
  const title = checkTitle("title", input.title);
  const parentId =
    input.parentId === undefined
      ? undefined
      : checkCollectionId("parentId", input.parentId);

  if (actor.type === "api_key" && !can(actor, Action.COLLECTION_CREATE)) {
    throw toolForbidden(
      Action.COLLECTION_CREATE,
      "This API key is limited to specific collections, so it can't create collections. Tell the user to create it in Dex or use a full-access key.",
    );
  }

  if (parentId) {
    await assertCanAccessCollection(actor, parentId);
    const member = await getActor(actor.userId, parentId);
    if (!can(member, Action.COLLECTION_UPDATE)) {
      throw toolForbidden(
        Action.COLLECTION_UPDATE,
        `Your role in collection ${parentId} doesn't allow creating sub-collections there. Tell the user; an owner or admin of that collection can create it.`,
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
