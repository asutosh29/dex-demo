import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { trpc } from "~/lib/trpc";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { useCollectionQuery } from "~/lib/hooks/use-collection-query";
import { GallerySidebar } from "~/components/gallery/gallery-sidebar";
import { GalleryHeader } from "~/components/gallery/gallery-header";
import { GalleryCard } from "~/components/gallery/gallery-card";
import { GalleryItemDetail } from "~/components/gallery/gallery-item-detail";
import { useBookmarks } from "~/components/gallery/use-bookmarks";
import type {
  GalleryCollection,
  GalleryItem,
  GallerySort,
} from "~/components/gallery/types";

export default function Gallery() {
  const { collectionId: routeCollectionId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [sort, setSort] = useState<GallerySort>("recent");
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const { data: collections, isLoading: isLoadingCollections } =
    useUserCollections();

  // Default to the first shared collection when visiting /gallery directly,
  // falling back to the first available collection.
  const defaultCollectionId = useMemo(() => {
    if (!collections || collections.length === 0) return undefined;
    const firstShared = collections.find((c: GalleryCollection) => c.isShared);
    return firstShared?.id ?? collections[0]?.id;
  }, [collections]);

  const activeCollectionId = routeCollectionId ?? defaultCollectionId;

  // Keep the URL in sync when landing on bare /gallery
  useEffect(() => {
    if (!routeCollectionId && defaultCollectionId) {
      navigate(`/gallery/${defaultCollectionId}`, { replace: true });
    }
  }, [routeCollectionId, defaultCollectionId, navigate]);

  const activeCollectionMeta = useMemo(
    () =>
      collections?.find((c: GalleryCollection) => c.id === activeCollectionId),
    [collections, activeCollectionId],
  );

  const { data: collection, isLoading: isLoadingCollection } =
    useCollectionQuery(activeCollectionId);

  const { data: members } = trpc.collectionAccess.getMembers.useQuery(
    { collectionId: activeCollectionId ?? "" },
    {
      enabled: !!activeCollectionId,
      staleTime: 5 * 60 * 1000,
    },
  );

  const collectionOwner = useMemo(() => {
    if (!members || members.length === 0) return null;
    const ownerMember = members.find((m) => m.role === "owner") ?? members[0];
    return ownerMember?.user ?? null;
  }, [members]);

  const membersById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof members>[number]["user"]>();
    if (!members) return map;
    for (const member of members) {
      if (member.user) {
        map.set(member.userId, member.user);
      }
    }
    return map;
  }, [members]);

  const getItemAuthor = useCallback(
    (item: GalleryItem) =>
      (item.creatorId ? membersById.get(item.creatorId) : undefined) ??
      collectionOwner,
    [membersById, collectionOwner],
  );

  const { isBookmarked, toggleBookmark, pendingIds } =
    useBookmarks(collections);

  const activeSubCollectionId = searchParams.get("sub");
  const activeItemId = searchParams.get("item");

  const handleSelectCollection = useCallback(
    (nextId: string) => {
      setSearchQuery("");
      navigate(`/gallery/${nextId}`);
    },
    [navigate],
  );

  const handleSelectSubCollection = useCallback(
    (subId: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (subId) {
            next.set("sub", subId);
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

  const handleSelectItem = useCallback(
    (item: GalleryItem) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("item", item.id);
        return next;
      });
    },
    [setSearchParams],
  );

  const handleCloseDetail = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("item");
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  // Deduplicate items by id (an item can appear if linked across root + sub)
  // then filter by subcollection tag & search, then sort.
  const filteredItems = useMemo(() => {
    const rawItems = collection?.items ?? [];

    let list = rawItems;

    if (activeSubCollectionId) {
      list = list.filter(
        (item: GalleryItem) => item.subCollection?.id === activeSubCollectionId,
      );
    } else {
      // Deduplicate when viewing "All"
      const seen = new Set<string>();
      list = list.filter((item: GalleryItem) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((item: GalleryItem) => {
        const title = item.title?.toLowerCase() ?? "";
        const tldr = item.tldr?.toLowerCase() ?? "";
        const url = item.url.toLowerCase();
        const tags = (item.tags ?? []).join(" ").toLowerCase();
        return (
          title.includes(q) ||
          tldr.includes(q) ||
          url.includes(q) ||
          tags.includes(q)
        );
      });
    }

    return [...list].sort((a, b) => {
      if (sort === "title") {
        return (a.title || a.url).localeCompare(b.title || b.url);
      }
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return sort === "recent" ? timeB - timeA : timeA - timeB;
    });
  }, [collection?.items, activeSubCollectionId, searchQuery, sort]);

  const activeItemIndex = useMemo(() => {
    if (!activeItemId) return -1;
    return filteredItems.findIndex((item) => item.id === activeItemId);
  }, [activeItemId, filteredItems]);

  const activeItem =
    activeItemIndex >= 0 ? filteredItems[activeItemIndex] : null;

  const handlePrevItem = useCallback(() => {
    if (activeItemIndex > 0) {
      handleSelectItem(filteredItems[activeItemIndex - 1]!);
    }
  }, [activeItemIndex, filteredItems, handleSelectItem]);

  const handleNextItem = useCallback(() => {
    if (activeItemIndex >= 0 && activeItemIndex < filteredItems.length - 1) {
      handleSelectItem(filteredItems[activeItemIndex + 1]!);
    }
  }, [activeItemIndex, filteredItems, handleSelectItem]);

  const collectionTitle =
    collection?.title ?? activeCollectionMeta?.title ?? "Gallery";

  const collectionSubtitle = useMemo(() => {
    if (!collection) return undefined;
    const count = filteredItems.length;
    const countText = `${count} ${count === 1 ? "item" : "items"}`;
    if (activeCollectionMeta?.isShared) {
      return `Shared feed · ${countText}`;
    }
    return countText;
  }, [collection, filteredItems.length, activeCollectionMeta?.isShared]);

  const isLoadingFeed =
    isLoadingCollections || (!!activeCollectionId && isLoadingCollection);

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <GallerySidebar
        collections={collections ?? []}
        activeCollectionId={activeCollectionId}
        onSelectCollection={handleSelectCollection}
        isLoading={isLoadingCollections}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 md:pl-56 min-w-0 flex flex-col">
        <GalleryHeader
          title={collectionTitle}
          subtitle={collectionSubtitle}
          subCollections={collection?.children ?? []}
          activeSubCollectionId={activeSubCollectionId}
          onSelectSubCollection={handleSelectSubCollection}
          sort={sort}
          onSortChange={setSort}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          isLoading={isLoadingFeed}
        />

        <main className="flex-1 px-5 md:px-8 pb-16 pt-2">
          {isLoadingFeed ? (
            <GallerySkeleton />
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-28 text-center">
              <p className="text-sm font-medium text-foreground">
                {searchQuery
                  ? "No matching items"
                  : activeSubCollectionId
                    ? "Nothing in this tag yet"
                    : "This collection is empty"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground max-w-xs">
                {searchQuery
                  ? "Try clearing your filter or switching to another tag."
                  : "Items saved into this collection will appear here as a visual feed."}
              </p>
              {(searchQuery || activeSubCollectionId) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    handleSelectSubCollection(null);
                  }}
                  className="mt-4 rounded-full bg-muted hover:bg-muted/80 px-4 py-1.5 text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  Show all items
                </button>
              )}
            </div>
          ) : (
            <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4">
              {filteredItems.map((item) => (
                <GalleryCard
                  key={`${item.subCollection?.id ?? "root"}:${item.id}`}
                  item={item}
                  owner={getItemAuthor(item)}
                  isBookmarked={isBookmarked(item.id)}
                  isBookmarkPending={pendingIds.has(item.id)}
                  onToggleBookmark={toggleBookmark}
                  onSelect={handleSelectItem}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {activeItem && (
        <GalleryItemDetail
          key={activeItem.id}
          item={activeItem}
          collectionTitle={collectionTitle}
          owner={getItemAuthor(activeItem)}
          isBookmarked={isBookmarked(activeItem.id)}
          isBookmarkPending={pendingIds.has(activeItem.id)}
          hasPrev={activeItemIndex > 0}
          hasNext={activeItemIndex < filteredItems.length - 1}
          onClose={handleCloseDetail}
          onPrev={handlePrevItem}
          onNext={handleNextItem}
          onToggleBookmark={toggleBookmark}
        />
      )}
    </div>
  );
}

function GallerySkeleton() {
  const heights = [
    "h-56",
    "h-72",
    "h-44",
    "h-64",
    "h-52",
    "h-80",
    "h-48",
    "h-60",
  ];
  return (
    <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4">
      {heights.map((h, i) => (
        <div
          key={i}
          className={`mb-4 break-inside-avoid rounded-2xl bg-muted/60 animate-pulse ${h}`}
        />
      ))}
    </div>
  );
}
