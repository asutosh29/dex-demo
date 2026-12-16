import { useState } from "react";
import { AnimatePresence } from "motion/react";
import { CollectionCard } from "./collection-card";
import { CollectionListRow } from "./collection-list-row";
import { useCollection } from "./collection-context";
import { useViewModeStore } from "~/lib/stores/view-mode-store";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@repo/ui/components/ui/context-menu";
import { ArrowUpLeft, CopyIcon, Trash } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { KEYCAP_CLASS, POPOVER_SURFACE } from "~/lib/ui-tokens";
import { authClient } from "~/lib/auth-client";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { GalleryItemDetail } from "~/components/gallery/gallery-item-detail";
import { useBookmarks } from "~/components/gallery/use-bookmarks";
import type { GalleryItem } from "~/components/gallery/types";
import { type AnyCollectionItem, placementKey } from "./use-collection-item";
import { trpc } from "~/lib/trpc";
import { toast } from "@repo/ui/components/ui/sonner";

function toGalleryItem(item: AnyCollectionItem): GalleryItem {
  return {
    id: item.id,
    url: item.url,
    title: item.title,
    tldr: item.tldr,
    tags: item.tags,
    favicon: item.favicon,
    image: item.image,
    type: item.type,
    creatorId: item.creatorId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    subCollection: item.subCollection ?? null,
  };
}

export function CollectionItems() {
  const {
    state: { collection, filter, filteredItems },
    meta: { collectionId },
  } = useCollection();

  const { viewMode } = useViewModeStore();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const { data: session } = authClient.useSession();
  const { data: userCollections } = useUserCollections();
  const { isBookmarked, toggleBookmark, pendingIds } =
    useBookmarks(userCollections);

  const currentUser = session?.user
    ? { name: session.user.name, image: session.user.image }
    : null;

  const activeItem =
    activeIndex !== null &&
    activeIndex >= 0 &&
    activeIndex < filteredItems.length
      ? filteredItems[activeIndex]
      : null;

  if (filteredItems.length === 0) {
    return (
      <div className="text-center py-16 text-sm text-muted-foreground">
        No {filter === "link" ? "" : filter} items found
      </div>
    );
  }

  return (
    <>
      {viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item, idx) => (
            <ActionsContextMenu
              collectionId={collectionId}
              item={item}
              key={placementKey(item)}
            >
              <CollectionCard
                item={item}
                collectionId={collectionId}
                onSelect={() => setActiveIndex(idx)}
              />
            </ActionsContextMenu>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {filteredItems.map((item, idx) => (
            <ActionsContextMenu
              key={placementKey(item)}
              item={item}
              collectionId={collectionId}
            >
              <CollectionListRow
                item={item}
                collectionId={collectionId}
                onSelect={() => setActiveIndex(idx)}
              />
            </ActionsContextMenu>
          ))}
        </div>
      )}

      <AnimatePresence>
        {activeItem && (
          <GalleryItemDetail
            key="collection-item-detail"
            item={toGalleryItem(activeItem)}
            collectionTitle={collection?.title || "Collection"}
            owner={currentUser}
            sidebarCollapsed
            isBookmarked={isBookmarked(activeItem.id)}
            isBookmarkPending={pendingIds.has(activeItem.id)}
            hasPrev={activeIndex !== null && activeIndex > 0}
            hasNext={
              activeIndex !== null && activeIndex < filteredItems.length - 1
            }
            onClose={() => setActiveIndex(null)}
            onPrev={() =>
              setActiveIndex((prev) =>
                prev !== null && prev > 0 ? prev - 1 : prev,
              )
            }
            onNext={() =>
              setActiveIndex((prev) =>
                prev !== null && prev < filteredItems.length - 1
                  ? prev + 1
                  : prev,
              )
            }
            onToggleBookmark={toggleBookmark}
          />
        )}
      </AnimatePresence>
    </>
  );
}

function ActionsContextMenu({
  collectionId,
  item,
  children,
}: {
  collectionId: string;
  item: AnyCollectionItem;
  children: React.ReactNode;
}) {
  const utils = trpc.useUtils();
  const sourceCollectionId = item.subCollection?.id ?? collectionId;
  const deleteMutation = trpc.collections.removeItem.useMutation({
    onSuccess: () => {
      [collectionId, sourceCollectionId]
        .filter((id): id is string => Boolean(id))
        .forEach((id) => utils.collections.get.invalidate({ id }));
      void utils.items.getRecents.invalidate();
      void utils.collections.getCollectionsAndItemsCount.invalidate();
      toast.success("Item deleted successfully");
    },
  });

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    deleteMutation.mutate({
      collectionId: sourceCollectionId,
      itemId: item.id,
    });
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger className="block min-w-0">
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className={cn("w-52", POPOVER_SURFACE)}>
        <ContextMenuGroup>
          <ContextMenuItem className="rounded-xl px-2.5 py-2 text-xs gap-2">
            <ArrowUpLeft className="size-3.5 text-muted-foreground" />
            <span>Move</span>
            <ContextMenuShortcut>
              <kbd className={KEYCAP_CLASS}>Drag</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem className="rounded-xl px-2.5 py-2 text-xs gap-2">
            <CopyIcon className="size-3.5 text-muted-foreground" />
            <span>Copy</span>
            <ContextMenuShortcut>
              <kbd className={KEYCAP_CLASS}>Shift + Drag</kbd>
            </ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuGroup>
        <ContextMenuSeparator className="my-1 bg-border/50" />
        <ContextMenuGroup>
          <ContextMenuItem
            onClick={handleDelete}
            variant="destructive"
            className="cursor-pointer rounded-xl px-2.5 py-2 text-xs gap-2"
          >
            <Trash className="size-3.5" />
            <span>Delete</span>
          </ContextMenuItem>
        </ContextMenuGroup>
      </ContextMenuContent>
    </ContextMenu>
  );
}
