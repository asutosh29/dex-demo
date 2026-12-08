import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence } from "motion/react";
import { GalleryItemDetail } from "~/components/gallery/gallery-item-detail";
import { useBookmarks } from "~/components/gallery/use-bookmarks";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { CollectionProvider } from "./collection-context";
import { CollectionHeader } from "./collection-header";
import { CollectionAddItemForm } from "./collection-add-item-form";
import { PasteUrlDialog } from "./paste-url-dialog";
import { CollectionFilters } from "./collection-filters";
import { CollectionItems } from "./collection-items";
import { CollectionEmptyState } from "./collection-empty-state";
import { CollectionSkeleton } from "./collection-skeleton";
import { CollectionNotFound } from "./collection-not-found";
import { useCollection } from "./collection-context";

type FilterType = "link" | "note";
type SubCollectionUpdater =
  string | null | ((prev: string | null) => string | null);

function CollectionContent() {
  const {
    state: { isLoading, notFound, collection, items, filteredItems },
  } = useCollection();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: collections } = useUserCollections();
  const { isBookmarked, toggleBookmark, pendingIds } =
    useBookmarks(collections);

  const activeItemId = searchParams.get("item");
  const filteredIndex = useMemo(
    () =>
      activeItemId
        ? filteredItems.findIndex((item) => item.id === activeItemId)
        : -1,
    [activeItemId, filteredItems],
  );
  const activeItem = useMemo(() => {
    if (!activeItemId) return null;
    if (filteredIndex >= 0) return filteredItems[filteredIndex] ?? null;
    return items.find((item) => item.id === activeItemId) ?? null;
  }, [activeItemId, filteredIndex, filteredItems, items]);
  const navigableItems = filteredIndex >= 0 ? filteredItems : [];

  const setActiveItemId = useCallback(
    (nextItemId: string | null) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (nextItemId) {
            next.set("item", nextItemId);
          } else {
            next.delete("item");
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  if (notFound) {
    return <CollectionNotFound />;
  }

  if (isLoading) {
    return <CollectionSkeleton />;
  }

  if (!collection) {
    return <CollectionEmptyState />;
  }

  return (
    <>
      <div className="space-y-6 w-full max-w-5xl mx-auto px-4 md:px-8 pt-2 pb-[calc(3rem+env(safe-area-inset-bottom,0px))]">
        {/* Collection Header */}
        <div className="space-y-4">
          <CollectionHeader />
          <CollectionAddItemForm />
          <PasteUrlDialog />
        </div>

        {items.length === 0 ? (
          <CollectionEmptyState />
        ) : (
          <>
            <CollectionFilters />
            <CollectionItems />
          </>
        )}
      </div>

      <AnimatePresence>
        {activeItem && (
          <GalleryItemDetail
            key="collection-item-detail"
            item={activeItem}
            collectionTitle={collection.title}
            sidebarCollapsed
            isBookmarked={isBookmarked(activeItem.id)}
            isBookmarkPending={pendingIds.has(activeItem.id)}
            hasPrev={filteredIndex > 0}
            hasNext={
              filteredIndex >= 0 && filteredIndex < navigableItems.length - 1
            }
            onClose={() => setActiveItemId(null)}
            onPrev={() => {
              const prev = navigableItems[filteredIndex - 1];
              if (prev) setActiveItemId(prev.id);
            }}
            onNext={() => {
              const next = navigableItems[filteredIndex + 1];
              if (next) setActiveItemId(next.id);
            }}
            onToggleBookmark={toggleBookmark}
          />
        )}
      </AnimatePresence>
    </>
  );
}

export function Collection({ collectionId }: { collectionId: string }) {
  const [filter, setFilter] = useState<FilterType>("link");
  const [searchParams, setSearchParams] = useSearchParams();

  const activeSubCollection = useMemo(
    () => searchParams.get("sub"),
    [searchParams],
  );

  const setActiveSubCollection = useCallback(
    (value: SubCollectionUpdater) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          const prev = next.get("sub");
          const resolved = typeof value === "function" ? value(prev) : value;

          if (resolved) {
            next.set("sub", resolved);
          } else {
            next.delete("sub");
          }
          next.delete("item");

          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return (
    <CollectionProvider
      collectionId={collectionId}
      filter={filter}
      activeSubCollection={activeSubCollection}
      onFilterChange={setFilter}
      onSubCollectionChange={setActiveSubCollection}
    >
      <CollectionContent />
    </CollectionProvider>
  );
}

// Export compound component API for external composition if needed
Collection.Provider = CollectionProvider;
Collection.Header = CollectionHeader;
Collection.AddItemForm = CollectionAddItemForm;
Collection.Filters = CollectionFilters;
Collection.Items = CollectionItems;
