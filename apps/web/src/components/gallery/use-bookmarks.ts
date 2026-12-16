import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "@repo/ui/components/ui/sonner";
import { trpc } from "~/lib/trpc";
import {
  BOOKMARK_COLLECTION_TITLE,
  isBookmarkCollectionTitle,
  type GalleryCollection,
} from "./types";

/**
 * Manages bookmarking items into a personal "Bookmark" collection.
 * If the user doesn't have one yet, it is created lazily on the first bookmark.
 */
export function useBookmarks(collections: GalleryCollection[] | undefined) {
  const utils = trpc.useUtils();
  const [optimisticOverrides, setOptimisticOverrides] = useState<
    Record<string, boolean>
  >({});
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const creatingCollectionRef = useRef<Promise<string> | null>(null);

  const bookmarkCollection = useMemo(() => {
    if (!collections) return undefined;
    // Prefer an owned, non-shared Bookmark collection if multiple match
    const matches = collections.filter((c) =>
      isBookmarkCollectionTitle(c.title),
    );
    return matches.find((c) => !c.isShared) ?? matches[0];
  }, [collections]);

  const bookmarkCollectionId = bookmarkCollection?.id;

  const { data: bookmarkData } = trpc.collections.get.useQuery(
    { id: bookmarkCollectionId ?? "" },
    {
      enabled: !!bookmarkCollectionId,
      staleTime: 60 * 1000,
    },
  );

  const createCollectionMutation = trpc.collections.create.useMutation();
  const addItemMutation = trpc.collections.addItem.useMutation();
  const removeItemMutation = trpc.collections.removeItem.useMutation();

  const serverBookmarkedIds = useMemo(() => {
    const ids = new Set<string>();
    if (bookmarkData?.items) {
      for (const item of bookmarkData.items) {
        ids.add(item.id);
      }
    }
    return ids;
  }, [bookmarkData]);

  const isBookmarked = useCallback(
    (itemId: string) => {
      if (itemId in optimisticOverrides) {
        return optimisticOverrides[itemId];
      }
      return serverBookmarkedIds.has(itemId);
    },
    [optimisticOverrides, serverBookmarkedIds],
  );

  const ensureBookmarkCollection = useCallback(async (): Promise<string> => {
    if (bookmarkCollectionId) {
      return bookmarkCollectionId;
    }

    if (creatingCollectionRef.current) {
      return creatingCollectionRef.current;
    }

    const promise = (async () => {
      const created = await createCollectionMutation.mutateAsync({
        title: BOOKMARK_COLLECTION_TITLE,
      });
      await utils.collections.getUserCollections.invalidate();
      return created.id;
    })();

    creatingCollectionRef.current = promise;
    try {
      return await promise;
    } finally {
      creatingCollectionRef.current = null;
    }
  }, [bookmarkCollectionId, createCollectionMutation, utils]);

  const toggleBookmark = useCallback(
    async (itemId: string) => {
      if (pendingIds.has(itemId)) return;

      const currentlyBookmarked = isBookmarked(itemId);
      const nextState = !currentlyBookmarked;

      setOptimisticOverrides((prev) => ({ ...prev, [itemId]: nextState }));
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.add(itemId);
        return next;
      });

      try {
        if (nextState) {
          const collectionId = await ensureBookmarkCollection();
          await addItemMutation.mutateAsync({ collectionId, itemId });
          await Promise.all([
            utils.collections.get.invalidate({ id: collectionId }),
            utils.collections.getCollectionsAndItemsCount.invalidate(),
          ]);
          toast.success("Saved to Bookmark");
        } else if (bookmarkCollectionId) {
          await removeItemMutation.mutateAsync({
            collectionId: bookmarkCollectionId,
            itemId,
          });
          await Promise.all([
            utils.collections.get.invalidate({ id: bookmarkCollectionId }),
            utils.collections.getCollectionsAndItemsCount.invalidate(),
          ]);
          toast.success("Removed from Bookmark");
        }
      } catch {
        setOptimisticOverrides((prev) => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
        toast.error(
          nextState ? "Could not bookmark item" : "Could not remove bookmark",
        );
      } finally {
        setPendingIds((prev) => {
          const next = new Set(prev);
          next.delete(itemId);
          return next;
        });
        setOptimisticOverrides((prev) => {
          const next = { ...prev };
          delete next[itemId];
          return next;
        });
      }
    },
    [
      addItemMutation,
      bookmarkCollectionId,
      ensureBookmarkCollection,
      isBookmarked,
      pendingIds,
      removeItemMutation,
      utils,
    ],
  );

  return {
    bookmarkCollection,
    bookmarkedCount: bookmarkData?.items.length ?? 0,
    isBookmarked,
    toggleBookmark,
    pendingIds,
  };
}
