import {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  useCollectionStore,
  type SubCollection,
} from "@/lib/stores/collection-store";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  CornerDownLeft,
  Folder,
  Globe,
  Loader,
  Plus,
  Search,
  Users,
} from "@repo/ui/icons";
import { CreateCollection } from "@/components/collection-screen/create-collection";
import { AnimatedCheck } from "@repo/ui/components/ui/animated-check";

function isBookmarkTitle(title: string) {
  return title.trim().toLowerCase() === "bookmark";
}

function getPageFavicon(): string | null {
  if (typeof document === "undefined") return null;
  const link = document.querySelector<HTMLLinkElement>(
    'link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]',
  );
  if (link?.href) return link.href;
  try {
    return `${window.location.origin}/favicon.ico`;
  } catch {
    return null;
  }
}

interface SavedTarget {
  collectionId: string;
  subCollectionId?: string;
  itemId?: string;
}

export function CollectionList() {
  const { collections, subCollections } = useCollectionStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<
    Set<string>
  >(new Set());
  const [selectedSubByCollection, setSelectedSubByCollection] = useState<
    Record<string, string | null>
  >({});
  const [existingCollectionIds, setExistingCollectionIds] = useState<
    Set<string>
  >(new Set());
  const [isCheckingExistence, setIsCheckingExistence] = useState(true);
  const [isAddingItems, setIsAddingItems] = useState(false);
  const [savedTarget, setSavedTarget] = useState<SavedTarget | null>(null);
  const [hoveringSaved, setHoveringSaved] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);

  // Read live SPA URL, title, and favicon on every mount
  const currentTabUrl =
    typeof window !== "undefined" ? window.location.href : "";
  const currentTitle =
    typeof document !== "undefined" ? document.title.trim() : "";
  const currentFavicon = useMemo(() => getPageFavicon(), []);
  const currentDomain = useMemo(() => {
    try {
      return new URL(currentTabUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }, [currentTabUrl]);

  const subsByParentId = useMemo(() => {
    const map = new Map<string, SubCollection[]>();
    for (const sub of subCollections) {
      const list = map.get(sub.parentId) ?? [];
      list.push(sub);
      map.set(sub.parentId, list);
    }
    return map;
  }, [subCollections]);

  const toggleCollection = useCallback(
    (collectionId: string) => {
      if (existingCollectionIds.has(collectionId)) return;

      setSelectedCollectionIds((prev) => {
        const newSet = new Set(prev);
        if (newSet.has(collectionId)) {
          newSet.delete(collectionId);
        } else {
          newSet.add(collectionId);
        }
        return newSet;
      });
    },
    [existingCollectionIds],
  );

  const toggleSubCollection = useCallback(
    (collectionId: string, subId: string) => {
      setSelectedSubByCollection((prev) => ({
        ...prev,
        [collectionId]: prev[collectionId] === subId ? null : subId,
      }));
    },
    [],
  );

  const filteredCollections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return collections;
    return collections.filter((c) => {
      if (c.title.toLowerCase().includes(q)) return true;
      const subs = subsByParentId.get(c.id) ?? [];
      return subs.some((s) => s.title.toLowerCase().includes(q));
    });
  }, [collections, subsByParentId, searchQuery]);

  // Clamp highlighted index when filtered list shrinks
  const safeHighlightIndex =
    filteredCollections.length === 0
      ? -1
      : Math.min(highlightedIndex, filteredCollections.length - 1);

  // Scroll highlighted row into view when navigating with arrow keys
  useEffect(() => {
    if (safeHighlightIndex < 0 || !listRef.current) return;
    const row = listRef.current.querySelector<HTMLElement>(
      `[data-col-index="${safeHighlightIndex}"]`,
    );
    row?.scrollIntoView({ block: "nearest" });
  }, [safeHighlightIndex]);

  useEffect(() => {
    if (!currentTabUrl) return;

    setIsCheckingExistence(true);
    browser.runtime.sendMessage(
      {
        type: "CHECK_ITEM_EXISTS",
        url: currentTabUrl,
      },
      (response) => {
        if (response?.ok && response.data?.itemExists) {
          setExistingCollectionIds(new Set(response.data.collectionIds));
        } else {
          setExistingCollectionIds(new Set());
        }
        setIsCheckingExistence(false);
      },
    );
  }, [currentTabUrl]);

  // Auto-close after saving unless the user is hovering the confirmation card
  useEffect(() => {
    if (!savedTarget || hoveringSaved) return;
    const timer = setTimeout(() => {
      window.dispatchEvent(new CustomEvent("toggle-ui"));
    }, 2400);
    return () => clearTimeout(timer);
  }, [savedTarget, hoveringSaved]);

  const saveToCollectionIds = useCallback(
    async (idsToSave: string[]) => {
      const collectionsToAdd = idsToSave.filter(
        (id) => !existingCollectionIds.has(id),
      );
      if (collectionsToAdd.length === 0 || isAddingItems) return;

      setIsAddingItems(true);
      try {
        const results = await Promise.all(
          collectionsToAdd.map(
            (collectionId) =>
              new Promise<{
                success: boolean;
                collectionId: string;
                subCollectionId?: string;
                itemId?: string;
              }>((resolve) => {
                const subCollectionId =
                  selectedSubByCollection[collectionId] ?? undefined;
                browser.runtime.sendMessage(
                  {
                    type: "ADD_ITEM_TO_COLLECTION",
                    url: currentTabUrl,
                    collectionId,
                    subCollectionId,
                  },
                  (response) => {
                    if (response?.ok) {
                      resolve({
                        success: true,
                        collectionId,
                        subCollectionId,
                        itemId: response.data?.id,
                      });
                    } else {
                      console.error(
                        `Failed to add to collection ${collectionId}:`,
                        response?.error,
                      );
                      resolve({ success: false, collectionId });
                    }
                  },
                );
              }),
          ),
        );

        const successful = results.filter((r) => r.success);
        const successfulIds = successful.map((r) => r.collectionId);

        setExistingCollectionIds(
          (prev) => new Set([...prev, ...successfulIds]),
        );
        setSelectedCollectionIds(new Set());

        if (successful.length > 0) {
          const first = successful[0]!;
          setSavedTarget({
            collectionId: first.collectionId,
            subCollectionId: first.subCollectionId,
            itemId: first.itemId,
          });
        }
      } finally {
        setIsAddingItems(false);
      }
    },
    [
      existingCollectionIds,
      isAddingItems,
      selectedSubByCollection,
      currentTabUrl,
    ],
  );

  const handleAddToCollections = () => {
    void saveToCollectionIds(Array.from(selectedCollectionIds));
  };

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const count = filteredCollections.length;
    if (count === 0) return;

    if (e.key === "ArrowDown" || (e.ctrlKey && e.key.toLowerCase() === "n")) {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % count);
      return;
    }

    if (e.key === "ArrowUp" || (e.ctrlKey && e.key.toLowerCase() === "p")) {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + count) % count);
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const target = filteredCollections[safeHighlightIndex];
      if (target) {
        toggleCollection(target.id);
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (selectedCollectionIds.size > 0) {
        void saveToCollectionIds(Array.from(selectedCollectionIds));
      } else {
        const target = filteredCollections[safeHighlightIndex];
        if (target && !existingCollectionIds.has(target.id)) {
          void saveToCollectionIds([target.id]);
        }
      }
    }
  };

  const handleOpenInGallery = () => {
    if (!savedTarget) return;
    browser.runtime.sendMessage({
      type: "OPEN_GALLERY",
      collectionId: savedTarget.collectionId,
      subCollectionId: savedTarget.subCollectionId,
      itemId: savedTarget.itemId,
    });
    window.dispatchEvent(new CustomEvent("toggle-ui"));
  };

  if (isCheckingExistence) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader className="size-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (savedTarget) {
    return (
      <div
        onMouseEnter={() => setHoveringSaved(true)}
        onMouseLeave={() => setHoveringSaved(false)}
        className="flex flex-col items-center justify-center py-8 px-6 space-y-3 text-center"
      >
        <AnimatedCheck />
        <div className="space-y-0.5 max-w-full">
          <p className="text-[15px] font-semibold tracking-tight text-foreground">
            Saved to Dex
          </p>
          <p className="text-xs text-muted-foreground truncate max-w-[260px]">
            {currentTitle || currentDomain}
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenInGallery}
          className="mt-1 inline-flex items-center gap-1.5 rounded-full h-8 px-3.5 text-xs font-medium bg-zinc-200/70 hover:bg-zinc-200 dark:bg-muted/75 dark:hover:bg-muted text-foreground transition-colors cursor-pointer"
        >
          <span>Open in Gallery</span>
          <ArrowUpRight className="size-3.5 text-muted-foreground" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-w-0 w-full">
      {/* Current page preview strip */}
      <div className="flex items-center gap-2 px-3.5 py-2 border-b border-border/50 bg-muted/20">
        <span className="size-5 rounded-md bg-zinc-200/70 dark:bg-muted/80 flex items-center justify-center shrink-0 overflow-hidden">
          {currentFavicon && !faviconFailed ? (
            <img
              src={currentFavicon}
              alt=""
              onError={() => setFaviconFailed(true)}
              className="size-3.5 object-contain"
            />
          ) : (
            <Globe className="size-3 text-muted-foreground" />
          )}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-medium text-foreground truncate leading-tight">
            {currentTitle || currentDomain || "Current tab"}
          </p>
          {currentDomain && currentTitle && (
            <p className="text-[10.5px] text-muted-foreground truncate leading-tight mt-0.5">
              {currentDomain}
            </p>
          )}
        </div>
      </div>

      {/* Borderless search bar with full keyboard navigation */}
      <div className="flex items-center gap-2 px-3.5 h-10 border-b border-border/50">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search collections..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setHighlightedIndex(0);
          }}
          onKeyDown={handleInputKeyDown}
          autoFocus
          className="w-full min-w-0 bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground/80 outline-none"
        />
        {isAddingItems && (
          <Loader className="size-3.5 animate-spin text-muted-foreground shrink-0" />
        )}
      </div>

      {/* Scrollable collections list */}
      <div
        ref={listRef}
        className="max-h-[248px] overflow-y-auto overflow-x-hidden overscroll-contain p-1.5 space-y-0.5 no-scrollbar"
      >
        {filteredCollections.length === 0 ? (
          <div className="p-1.5">
            <CreateCollection defaultTitle={searchQuery} asChild>
              <button
                type="button"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl h-9 px-3 text-xs font-medium text-foreground bg-zinc-200/65 hover:bg-zinc-200 dark:bg-muted/70 dark:hover:bg-muted transition-colors cursor-pointer"
              >
                <Plus className="size-3.5 shrink-0" />
                <span className="truncate">
                  Create &ldquo;{searchQuery}&rdquo;
                </span>
              </button>
            </CreateCollection>
          </div>
        ) : (
          filteredCollections.map((collection, index) => {
            const alreadyExists = existingCollectionIds.has(collection.id);
            const isSelected = selectedCollectionIds.has(collection.id);
            const isHighlighted = index === safeHighlightIndex;
            const isBookmark = isBookmarkTitle(collection.title);
            const subs = subsByParentId.get(collection.id) ?? [];
            const activeSubId = selectedSubByCollection[collection.id] ?? null;

            return (
              <div key={collection.id} data-col-index={index}>
                <button
                  type="button"
                  disabled={alreadyExists}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onClick={() => toggleCollection(collection.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    alreadyExists
                      ? "opacity-60 cursor-not-allowed"
                      : isSelected
                        ? "bg-zinc-200/80 dark:bg-muted cursor-pointer"
                        : isHighlighted
                          ? "bg-zinc-200/55 dark:bg-muted/70 cursor-pointer"
                          : "hover:bg-zinc-200/50 dark:hover:bg-muted/60 cursor-pointer"
                  }`}
                >
                  {/* Collection type icon */}
                  <span className="size-7 rounded-lg bg-zinc-200/65 dark:bg-muted/80 flex items-center justify-center shrink-0 text-muted-foreground">
                    {isBookmark ? (
                      <Bookmark className="size-3.5" />
                    ) : collection.isShared ? (
                      <Users className="size-3.5" />
                    ) : (
                      <Folder className="size-3.5" />
                    )}
                  </span>

                  {/* Title */}
                  <span className="flex-1 min-w-0 text-[13px] font-medium text-foreground truncate">
                    {collection.title}
                  </span>

                  {/* Right meta pills & check */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {alreadyExists ? (
                      <span className="rounded-full bg-foreground/10 dark:bg-foreground/15 px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                        Saved
                      </span>
                    ) : (
                      <>
                        {collection.isShared && (
                          <span className="rounded-full bg-zinc-200/70 dark:bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">
                            Shared
                          </span>
                        )}
                        {isHighlighted && selectedCollectionIds.size === 0 ? (
                          <CornerDownLeft className="size-3.5 text-muted-foreground/80" />
                        ) : (
                          <span
                            className={`size-4 rounded-full flex items-center justify-center transition-colors ${
                              isSelected
                                ? "bg-foreground text-background"
                                : "ring-1 ring-border/90"
                            }`}
                          >
                            {isSelected && (
                              <Check className="size-2.5" strokeWidth={2.5} />
                            )}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </button>

                {/* Inline subcollection pills when this collection is selected */}
                {isSelected && !alreadyExists && subs.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1 pb-1.5 pl-11 pr-2">
                    {subs.map((sub) => {
                      const subSelected = activeSubId === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          title={sub.title}
                          onClick={() =>
                            toggleSubCollection(collection.id, sub.id)
                          }
                          className={`inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                            subSelected
                              ? "bg-foreground text-background"
                              : "bg-zinc-200/65 text-zinc-700 hover:bg-zinc-200 dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
                          }`}
                        >
                          {subSelected && (
                            <Check
                              className="size-2.5 shrink-0"
                              strokeWidth={2.5}
                            />
                          )}
                          <span className="truncate">{sub.title}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer: keyboard hints + primary save pill */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-border/50 bg-muted/20">
        <div className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] px-1 font-sans text-[10px] font-medium leading-none bg-zinc-200/70 text-muted-foreground dark:bg-muted">
              ↑↓
            </kbd>
            <span>move</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] px-1 font-sans text-[10px] font-medium leading-none bg-zinc-200/70 text-muted-foreground dark:bg-muted">
              ↵
            </kbd>
            <span>save</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] px-1 font-sans text-[10px] font-medium leading-none bg-zinc-200/70 text-muted-foreground dark:bg-muted">
              Tab
            </kbd>
            <span>multi</span>
          </span>
        </div>

        {selectedCollectionIds.size > 0 && (
          <button
            type="button"
            onClick={handleAddToCollections}
            disabled={isAddingItems}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full h-7 px-3.5 text-xs font-medium bg-foreground text-background hover:bg-foreground/90 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isAddingItems ? (
              <>
                <Loader className="size-3 animate-spin" />
                <span>Saving…</span>
              </>
            ) : (
              <span>
                Save
                {selectedCollectionIds.size > 1
                  ? ` (${selectedCollectionIds.size})`
                  : ""}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
