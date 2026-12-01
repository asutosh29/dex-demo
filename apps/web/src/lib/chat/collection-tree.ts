/** A collection as the viewCollections tool returns it. */
export type ListedCollection = {
  id: string;
  title: string;
  parentId: string | null;
};

export type CollectionBranch = {
  root: ListedCollection;
  subs: ListedCollection[];
};

/**
 * The tool's flat list as a tree: top-level collections in the order
 * returned, each with the sub-collections whose parent it is. Collections
 * nest one level deep, so two levels cover it. A sub-collection whose
 * parent isn't listed (shared with you on its own) is a row of its own.
 */
export function collectionTree(
  collections: ListedCollection[],
): CollectionBranch[] {
  const listed = new Set(collections.map((c) => c.id));
  return collections
    .filter((c) => !c.parentId || !listed.has(c.parentId))
    .map((root) => ({
      root,
      subs: collections.filter((c) => c.parentId === root.id),
    }));
}

/** "Viewed 3 collections" counts the rows; sub-collections are the rest. */
export function collectionCounts(collections: ListedCollection[]) {
  const rows = collectionTree(collections).length;
  return { rows, subs: collections.length - rows };
}
