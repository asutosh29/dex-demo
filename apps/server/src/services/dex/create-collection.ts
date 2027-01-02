import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "~/db/client";
import { collectionsTable } from "~/db/schema";
import { resolveCollection } from "~/services/collection/resolve";
import { collectionService } from "~/services/collection.service";
import {
  attachCreatedRootToGrant,
  effectiveGrantCollections,
  scopesForCreatedRoot,
} from "~/mcp/workos-grant-store";
import { Action, can, getActor } from "~/services/rbac";
import { assertCanAccessCollection, collectionIsAccessible } from "./access";
import type { AccessActor } from "./actor";
import { forbidden } from "~/services/rbac/errors";
import { nestingTooDeepUnder, noAccessibleCollection } from "./errors";
import { checkCollectionId, checkTitle, MAX_TITLE_LENGTH } from "./input";
import { ok, type OperationResult } from "./result";

/**
 * Each surface (agent, MCP) supplies its own model-visible description and
 * `parentId` text through this factory; the operation itself is shared.
 */
export function createCollectionTool(text: {
  description: string;
  parentIdDescription: string;
}): {
  name: "create_collection";
  description: string;
  inputSchema: z.ZodObject<{
    title: z.ZodString;
    parentId: z.ZodOptional<z.ZodNullable<z.ZodString>>;
  }>;
} {
  return {
    name: "create_collection" as const,
    description: text.description,
    inputSchema: z.object({
      title: z
        .string()
        .describe(
          `Title of the new collection: non-blank, at most ${MAX_TITLE_LENGTH} characters`,
        ),
      parentId: z.string().nullish().describe(text.parentIdDescription),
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
  actor: AccessActor,
  input: CreateCollectionInput,
  rootFilter?: string[],
): Promise<
  OperationResult<{
    success: true;
    collection: { id: string; title: string; parentId: string | null };
    warning?: string;
  }>
> {
  const title = checkTitle("title", input.title);
  const parentId =
    input.parentId == null
      ? undefined
      : checkCollectionId("parentId", input.parentId);

  if (actor.type === "api_key" && !can(actor, Action.COLLECTION_CREATE)) {
    throw forbidden(
      Action.COLLECTION_CREATE,
      "This API key is limited to specific collections, so it can't create collections. Tell the user to create it in Dex or use a full-access key.",
    );
  }

  if (actor.type === "oauth" && !parentId) {
    if (!actor.allowRootCreate) {
      throw forbidden(
        Action.COLLECTION_CREATE,
        "This connection cannot create new top-level collections.",
      );
    }
  } else if (actor.type === "oauth" && !rootFilter?.length) {
    throw forbidden(
      Action.COLLECTION_CREATE,
      "This connection cannot create collections in that location.",
    );
  }

  if (parentId) {
    await assertCanAccessCollection(actor, parentId, rootFilter);
    const parent = await resolveCollection(parentId);
    if (!parent.isRoot) {
      throw nestingTooDeepUnder(parentId, await collectionTitle(parent.rootId));
    }
    const member = await getActor(actor.userId, parentId);
    if (!can(member, Action.COLLECTION_UPDATE)) {
      throw forbidden(
        Action.COLLECTION_UPDATE,
        `Your role in collection ${parentId} doesn't allow creating sub-collections there. Tell the user; an owner or admin of that collection can create it.`,
      );
    }
  }

  const namesake = await visibleNamesake(
    actor,
    title,
    parentId ?? null,
    rootFilter,
  );
  const collection = await collectionService.createCollection(
    actor.userId,
    title,
    parentId,
  );

  if (actor.type === "oauth" && !parentId) {
    const grantCollections = await effectiveGrantCollections(
      actor.connection.grantId,
      actor.userId,
    );
    const scopes = scopesForCreatedRoot(grantCollections);
    await attachCreatedRootToGrant(
      actor.connection.grantId,
      collection.id,
      scopes,
    );
  }

  return ok({
    success: true as const,
    collection: {
      id: collection.id,
      title: collection.title,
      parentId: collection.parentId,
    },
    ...(namesake && {
      warning: `You already have a collection titled "${namesake.title}" (${namesake.id}) here. A second one was created anyway; tell the user in case they meant the existing one.`,
    }),
  });
}

async function collectionTitle(id: string) {
  const [row] = await db
    .select({ id: collectionsTable.id, title: collectionsTable.title })
    .from(collectionsTable)
    .where(eq(collectionsTable.id, id))
    .limit(1);
  if (!row) throw noAccessibleCollection(id);
  return row;
}

/**
 * The oldest collection the actor can see under the same parent (or among
 * their roots) whose title matches, ignoring case and outer spaces.
 */
async function visibleNamesake(
  actor: AccessActor,
  title: string,
  parentId: string | null,
  rootFilter?: string[],
) {
  const [row] = await db
    .select({ id: collectionsTable.id, title: collectionsTable.title })
    .from(collectionsTable)
    .where(
      and(
        parentId === null
          ? isNull(collectionsTable.parentId)
          : eq(collectionsTable.parentId, parentId),
        sql`lower(trim(${collectionsTable.title})) = lower(${title})`,
        collectionIsAccessible(actor, rootFilter),
      ),
    )
    .orderBy(asc(collectionsTable.id))
    .limit(1);
  return row;
}
