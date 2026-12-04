import { asc, eq, inArray, and } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "~/db/client";
import { collectionItemsTable, collectionsTable } from "~/db/schema";
import { collectionIsAccessible } from "./access";
import type { ReadOperationActor } from "./actor";

/** A collection holding an item; `parent: null` means it is a root. */
export type Placement = {
  id: string;
  name: string;
  parent: { id: string; name: string } | null;
};

type ItemFields = {
  id: string;
  title: string;
  url: string;
  tldr: string;
  tags: string[];
};

/** An item's fields as the agent and MCP tools show them. */
export type ItemView = ItemFields;

/** An item view with every collection the caller can see that holds it. */
export type PlacedItemView = ItemView & { placements: Placement[] };

export function itemView(item: ItemFields): ItemView {
  return {
    id: item.id,
    title: item.title,
    url: item.url,
    tldr: item.tldr,
    tags: item.tags,
  };
}

/**
 * Every collection the actor can see that holds one of `itemIds`, grouped
 * by item. Collections the actor can't see are never listed.
 */
async function placementsByItem(
  actor: ReadOperationActor,
  itemIds: string[],
  rootFilter?: string[],
): Promise<Map<string, Placement[]>> {
  const byItem = new Map<string, Placement[]>();
  if (itemIds.length === 0) return byItem;

  const parent = alias(collectionsTable, "parent");
  const rows = await db
    .select({
      itemId: collectionItemsTable.itemId,
      id: collectionsTable.id,
      name: collectionsTable.title,
      parentId: parent.id,
      parentName: parent.title,
    })
    .from(collectionItemsTable)
    .innerJoin(
      collectionsTable,
      eq(collectionItemsTable.collectionId, collectionsTable.id),
    )
    .leftJoin(parent, eq(collectionsTable.parentId, parent.id))
    .where(
      and(
        inArray(collectionItemsTable.itemId, itemIds),
        collectionIsAccessible(actor, rootFilter),
      ),
    )
    .orderBy(asc(collectionsTable.id));

  for (const row of rows) {
    const placements = byItem.get(row.itemId) ?? [];
    placements.push({
      id: row.id,
      name: row.name,
      parent:
        row.parentId === null || row.parentName === null
          ? null
          : { id: row.parentId, name: row.parentName },
    });
    byItem.set(row.itemId, placements);
  }
  return byItem;
}

/**
 * The agent/MCP shape of `items`, in the given order: the item fields plus
 * `placements`, loaded in one query for the whole list.
 */
export async function placedItemViews(
  actor: ReadOperationActor,
  items: ItemFields[],
  rootFilter?: string[],
): Promise<PlacedItemView[]> {
  const byItem = await placementsByItem(
    actor,
    items.map((i) => i.id),
    rootFilter,
  );
  return items.map((item) => ({
    ...itemView(item),
    placements: byItem.get(item.id) ?? [],
  }));
}
