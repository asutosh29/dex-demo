import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { useCollectionQuery } from "~/lib/hooks/use-collection-query";
import { GallerySidebar } from "~/components/gallery/gallery-sidebar";
import { GalleryHeader } from "~/components/gallery/gallery-header";
import { GalleryCard } from "~/components/gallery/gallery-card";
import { GalleryItemDetail } from "~/components/gallery/gallery-item-detail";
import { ShortcutsDialog } from "~/components/gallery/shortcuts-dialog";
import { SmoothCursor } from "~/components/gallery/smooth-cursor";
import { useBookmarks } from "~/components/gallery/use-bookmarks";
import type {
  GalleryCollection,
  GalleryItem,
  GalleryPerson,
  GallerySort,
} from "~/components/gallery/types";

const INITIAL_BATCH_SIZE = 16;
const BATCH_INCREMENT = 16;
const MIN_COLUMNS = 1;
const MAX_COLUMNS = 7;
const COLUMNS_STORAGE_KEY = "dex:gallery-columns";

function clampColumns(value: number): number {
  return Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.round(value)));
}

function readStoredColumns(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return null;
    return clampColumns(parsed);
  } catch {
    return null;
  }
}

function writeStoredColumns(value: number | null): void {
  if (typeof window === "undefined") return;
  try {
    if (value === null) {
      window.localStorage.removeItem(COLUMNS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(COLUMNS_STORAGE_KEY, String(value));
    }
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

function getResponsiveColumnCount(): number {
  if (typeof window === "undefined") return 4;
  if (window.matchMedia("(min-width: 1280px)").matches) return 4;
  if (window.matchMedia("(min-width: 1024px)").matches) return 3;
  if (window.matchMedia("(min-width: 640px)").matches) return 2;
  return 1;
}

function useResponsiveColumnCount(): number {
  const [cols, setCols] = useState(getResponsiveColumnCount);

  useEffect(() => {
    const queries = [
      window.matchMedia("(min-width: 1280px)"),
      window.matchMedia("(min-width: 1024px)"),
      window.matchMedia("(min-width: 640px)"),
    ];
    const update = () => setCols(getResponsiveColumnCount());
    for (const mq of queries) {
      mq.addEventListener("change", update);
    }
    return () => {
      for (const mq of queries) {
        mq.removeEventListener("change", update);
      }
    };
  }, []);

  return cols;
}

export default function Gallery() {
  const { collectionId: routeCollectionId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [sort, setSort] = useState<GallerySort>("recent");
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [activePersonIds, setActivePersonIds] = useState<string[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const responsiveColumnCount = useResponsiveColumnCount();
  const [customColumns, setCustomColumns] = useState<number | null>(
    readStoredColumns,
  );
  const columnCount = customColumns ?? responsiveColumnCount;
  const [columnHudLabel, setColumnHudLabel] = useState<string | null>(null);
  const columnHudTimerRef = useRef<number | null>(null);

  const showColumnHud = useCallback((label: string) => {
    setColumnHudLabel(label);
    if (columnHudTimerRef.current !== null) {
      window.clearTimeout(columnHudTimerRef.current);
    }
    columnHudTimerRef.current = window.setTimeout(() => {
      setColumnHudLabel(null);
      columnHudTimerRef.current = null;
    }, 1200);
  }, []);

  useEffect(() => {
    return () => {
      if (columnHudTimerRef.current !== null) {
        window.clearTimeout(columnHudTimerRef.current);
      }
    };
  }, []);

  const setColumnsDirectly = useCallback(
    (nextRaw: number) => {
      const next = clampColumns(nextRaw);
      setCustomColumns(next);
      writeStoredColumns(next);
      showColumnHud(`${next} ${next === 1 ? "column" : "columns"}`);
    },
    [showColumnHud],
  );

  const adjustColumns = useCallback(
    (delta: 1 | -1) => {
      setColumnsDirectly(columnCount + delta);
    },
    [columnCount, setColumnsDirectly],
  );

  const adjustColumnsRef = useRef(adjustColumns);
  adjustColumnsRef.current = adjustColumns;

  const columnCountRef = useRef(columnCount);
  columnCountRef.current = columnCount;

  const prefersReducedMotion = useReducedMotion() ?? false;
  const prefersReducedMotionRef = useRef(prefersReducedMotion);
  prefersReducedMotionRef.current = prefersReducedMotion;

  const feedMainRef = useRef<HTMLElement | null>(null);
  const gridWrapperRef = useRef<HTMLDivElement | null>(null);
  const gridScale = useMotionValue(1);
  const gridTransform = useTransform(gridScale, (s) =>
    Math.abs(s - 1) < 0.0005 ? "none" : `scale(${s.toFixed(4)})`,
  );

  const resetColumns = useCallback(() => {
    setCustomColumns(null);
    writeStoredColumns(null);
    showColumnHud(
      `Auto · ${responsiveColumnCount} ${responsiveColumnCount === 1 ? "column" : "columns"}`,
    );
  }, [responsiveColumnCount, showColumnHud]);

  const handleToggleTag = useCallback((tag: string) => {
    setActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }, []);

  const handleTogglePerson = useCallback((personId: string) => {
    setActivePersonIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId],
    );
  }, []);

  const handleClearFilters = useCallback(() => {
    setActiveTags([]);
    setActivePersonIds([]);
  }, []);

  const activeItemIdParam = searchParams.get("item");

  // Keyboard shortcuts:
  // - Cmd/Ctrl + B: toggle sidebar (desktop rail on md+, drawer below md)
  // - Cmd/Ctrl + Shift + 1–7: set gallery columns directly (1–7)
  // - Cmd/Ctrl + Shift + '+' / '-': increase / decrease gallery columns (1–7)
  // - Cmd/Ctrl + Shift + 0: reset gallery columns to responsive default
  // - X: clear all active filters (when not typing in an input or modal)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "b"
      ) {
        e.preventDefault();
        if (window.matchMedia("(min-width: 768px)").matches) {
          setSidebarCollapsed((prev) => !prev);
        } else {
          setMobileSidebarOpen((prev) => !prev);
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey) {
        const digitMatch = /^(?:Digit|Numpad)([1-7])$/.exec(e.code);
        const directColumn = digitMatch
          ? Number.parseInt(digitMatch[1]!, 10)
          : /^[1-7]$/.test(e.key)
            ? Number.parseInt(e.key, 10)
            : null;
        const isIncrease =
          e.key === "+" ||
          e.key === "=" ||
          e.code === "Equal" ||
          e.code === "NumpadAdd";
        const isDecrease =
          e.key === "-" ||
          e.key === "_" ||
          e.code === "Minus" ||
          e.code === "NumpadSubtract";
        const isReset =
          e.code === "Digit0" ||
          e.code === "Numpad0" ||
          e.key === "0" ||
          e.key === ")";

        if (directColumn !== null || isIncrease || isDecrease || isReset) {
          if (
            activeItemIdParam ||
            document.querySelector('[role="dialog"][data-state="open"]')
          ) {
            return;
          }
          e.preventDefault();
          if (directColumn !== null) {
            setColumnsDirectly(directColumn);
          } else if (isIncrease) {
            adjustColumns(1);
          } else if (isDecrease) {
            adjustColumns(-1);
          } else {
            resetColumns();
          }
          return;
        }
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key.toLowerCase() === "x" &&
        (activeTags.length > 0 || activePersonIds.length > 0)
      ) {
        const target = e.target;
        if (
          target instanceof HTMLElement &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable ||
            target.closest('[contenteditable="true"], [role="textbox"]'))
        ) {
          return;
        }
        if (document.querySelector('[role="dialog"][data-state="open"]')) {
          return;
        }
        e.preventDefault();
        handleClearFilters();
      }
    };
    document.addEventListener("keydown", handleKeyDown, { capture: true });
    return () =>
      document.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [
    activeItemIdParam,
    activeTags.length,
    activePersonIds.length,
    adjustColumns,
    handleClearFilters,
    resetColumns,
    setColumnsDirectly,
  ]);

  // Pinch-in / pinch-out on the gallery feed to change column count:
  // - Trackpad pinch fires `wheel` with `ctrlKey: true` (deltaY > 0 = pinch in = more cols)
  // - Touchscreens fire 2-finger `touchstart`/`touchmove` (closer = pinch in = more cols)
  useEffect(() => {
    const el = feedMainRef.current;
    if (!el) return;

    const WHEEL_THRESHOLD = 40;
    const WHEEL_RESET_MS = 250;
    const WHEEL_COOLDOWN_MS = 180;
    const TOUCH_RATIO_STEP = 1.22;
    const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];

    let wheelAccum = 0;
    let lastWheelAt = 0;
    let wheelCooldownUntil = 0;
    let touchStartDist: number | null = null;
    let activeAnim: ReturnType<typeof animate> | null = null;

    const isOverlayOpen = () =>
      Boolean(
        activeItemIdParam ||
        document.querySelector('[role="dialog"][data-state="open"]'),
      );

    const stopAnim = () => {
      if (activeAnim) {
        activeAnim.stop();
        activeAnim = null;
      }
    };

    const setPinchOrigin = (clientX: number, clientY: number) => {
      const gridEl = gridWrapperRef.current;
      if (!gridEl) return;
      const rect = gridEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = Math.min(rect.width, Math.max(0, clientX - rect.left));
      const y = Math.min(rect.height, Math.max(0, clientY - rect.top));
      gridEl.style.transformOrigin = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    };

    const commitColumnStep = (delta: 1 | -1) => {
      const prevCols = columnCountRef.current;
      const nextCols = clampColumns(prevCols + delta);
      if (nextCols === prevCols) return;

      adjustColumnsRef.current(delta);

      if (prefersReducedMotionRef.current) {
        gridScale.set(1);
        return;
      }

      stopAnim();
      gridScale.set(delta < 0 ? 0.94 : 1.06);
      activeAnim = animate(gridScale, 1, {
        duration: 0.24,
        ease: EASE_IN_OUT,
      });
    };

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || e.altKey || e.metaKey) return;
      if (isOverlayOpen()) return;

      e.preventDefault();

      const now = performance.now();
      if (now < wheelCooldownUntil) return;
      if (now - lastWheelAt > WHEEL_RESET_MS) {
        wheelAccum = 0;
      }
      lastWheelAt = now;
      wheelAccum += e.deltaY;

      if (wheelAccum >= WHEEL_THRESHOLD) {
        wheelAccum = 0;
        wheelCooldownUntil = now + WHEEL_COOLDOWN_MS;
        setPinchOrigin(e.clientX, e.clientY);
        commitColumnStep(1);
      } else if (wheelAccum <= -WHEEL_THRESHOLD) {
        wheelAccum = 0;
        wheelCooldownUntil = now + WHEEL_COOLDOWN_MS;
        setPinchOrigin(e.clientX, e.clientY);
        commitColumnStep(-1);
      }
    };

    const handleGesture = (e: Event) => {
      if (isOverlayOpen()) return;
      e.preventDefault();
    };

    const getTouchMetrics = (touches: TouchList) => {
      const a = touches[0]!;
      const b = touches[1]!;
      return {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        midX: (a.clientX + b.clientX) / 2,
        midY: (a.clientY + b.clientY) / 2,
      };
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && !isOverlayOpen()) {
        touchStartDist = getTouchMetrics(e.touches).dist;
      } else if (e.touches.length !== 2) {
        touchStartDist = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || touchStartDist === null) return;
      if (isOverlayOpen()) {
        touchStartDist = null;
        return;
      }

      e.preventDefault();
      const { dist, midX, midY } = getTouchMetrics(e.touches);
      if (touchStartDist <= 0) {
        touchStartDist = dist;
        return;
      }

      const ratio = dist / touchStartDist;
      if (ratio >= TOUCH_RATIO_STEP) {
        touchStartDist = dist;
        setPinchOrigin(midX, midY);
        commitColumnStep(-1);
      } else if (ratio <= 1 / TOUCH_RATIO_STEP) {
        touchStartDist = dist;
        setPinchOrigin(midX, midY);
        commitColumnStep(1);
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        touchStartDist = null;
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("gesturestart", handleGesture, { passive: false });
    el.addEventListener("gesturechange", handleGesture, { passive: false });
    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchEnd, { passive: true });

    return () => {
      stopAnim();
      gridScale.set(1);
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("gesturestart", handleGesture);
      el.removeEventListener("gesturechange", handleGesture);
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [activeItemIdParam, gridScale]);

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
      setActiveTags([]);
      setActivePersonIds([]);
      navigate(`/gallery/${nextId}`);
    },
    [navigate],
  );

  const handleSelectSubCollection = useCallback(
    (subId: string | null) => {
      setActiveTags([]);
      setActivePersonIds([]);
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

  const handleJumpToSubCollection = useCallback(
    (collectionId: string, subId: string) => {
      if (collectionId === activeCollectionId) {
        handleSelectSubCollection(subId);
        return;
      }
      setActiveTags([]);
      setActivePersonIds([]);
      navigate(`/gallery/${collectionId}?sub=${encodeURIComponent(subId)}`);
    },
    [activeCollectionId, handleSelectSubCollection, navigate],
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

  // Base list for the current collection / subcollection (deduplicated)
  const scopedItems = useMemo(() => {
    const rawItems = collection?.items ?? [];

    if (activeSubCollectionId) {
      return rawItems.filter(
        (item: GalleryItem) => item.subCollection?.id === activeSubCollectionId,
      );
    }

    const seen = new Set<string>();
    return rawItems.filter((item: GalleryItem) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [collection?.items, activeSubCollectionId]);

  // Map of persisted tag group label -> normalized raw tags (when available)
  const tagGroupMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    const groups = collection?.tagGroups ?? [];
    for (const group of groups) {
      const label = group.label.trim();
      if (!label || group.tags.length === 0) continue;
      map.set(
        label,
        new Set(group.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)),
      );
    }
    return map;
  }, [collection?.tagGroups]);

  // Filter pills: use persisted tag groups when available (showing only groups
  // that match at least one item in the current scope), otherwise fall back to
  // raw unique tags sorted by frequency.
  const availableTags = useMemo(() => {
    if (tagGroupMap.size > 0) {
      const presentTags = new Set<string>();
      for (const item of scopedItems) {
        for (const rawTag of item.tags ?? []) {
          const normalized = rawTag.trim().toLowerCase();
          if (normalized) presentTags.add(normalized);
        }
      }

      const labels: string[] = [];
      for (const [label, groupTags] of tagGroupMap.entries()) {
        for (const t of groupTags) {
          if (presentTags.has(t)) {
            labels.push(label);
            break;
          }
        }
      }
      return labels;
    }

    const counts = new Map<string, number>();
    for (const item of scopedItems) {
      for (const rawTag of item.tags ?? []) {
        const tag = rawTag.trim();
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag);
  }, [scopedItems, tagGroupMap]);

  // Contributors for the current collection/subcollection (sorted by saves)
  const people = useMemo<GalleryPerson[]>(() => {
    if (!members || members.length <= 1) return [];

    const counts = new Map<string, number>();
    for (const item of scopedItems) {
      const authorId = item.creatorId ?? collectionOwner?.id;
      if (!authorId) continue;
      counts.set(authorId, (counts.get(authorId) ?? 0) + 1);
    }

    const list: GalleryPerson[] = [];
    for (const member of members) {
      if (!member.user) continue;
      const itemCount = counts.get(member.userId) ?? 0;
      if (itemCount === 0) continue;
      list.push({
        id: member.userId,
        name: member.user.name || member.user.email || "Member",
        image: member.user.image ?? null,
        itemCount,
      });
    }

    return list.sort(
      (a, b) => b.itemCount - a.itemCount || a.name.localeCompare(b.name),
    );
  }, [members, scopedItems, collectionOwner?.id]);

  // Apply multi-select person + multi-select tag / tag-group filters and sort
  const filteredItems = useMemo(() => {
    let list = scopedItems;

    if (activePersonIds.length > 0) {
      const selectedPeople = new Set(activePersonIds);
      list = list.filter((item: GalleryItem) => {
        const authorId = item.creatorId ?? collectionOwner?.id;
        return Boolean(authorId && selectedPeople.has(authorId));
      });
    }

    if (activeTags.length > 0) {
      const targetTagSet = new Set<string>();
      for (const selected of activeTags) {
        const groupTags = tagGroupMap.get(selected);
        if (groupTags) {
          for (const gt of groupTags) targetTagSet.add(gt);
        } else {
          targetTagSet.add(selected.toLowerCase());
        }
      }

      list = list.filter((item: GalleryItem) =>
        (item.tags ?? []).some((t: string) =>
          targetTagSet.has(t.trim().toLowerCase()),
        ),
      );
    }

    return [...list].sort((a, b) => {
      if (sort === "title") {
        return (a.title || a.url).localeCompare(b.title || b.url);
      }
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return sort === "recent" ? timeB - timeA : timeA - timeB;
    });
  }, [
    scopedItems,
    activePersonIds,
    collectionOwner?.id,
    activeTags,
    tagGroupMap,
    sort,
  ]);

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

  const activeSubCollectionTitle = activeSubCollectionId
    ? collection?.children.find((sub) => sub.id === activeSubCollectionId)
        ?.title
    : undefined;

  const collectionSubtitle = useMemo(() => {
    if (!collection) return undefined;
    const count = filteredItems.length;
    const countText = `${count} ${count === 1 ? "item" : "items"}`;
    if (activeSubCollectionTitle) {
      return `${collection.title} · ${countText}`;
    }
    if (activeCollectionMeta?.isShared) {
      return `Shared feed · ${countText}`;
    }
    return countText;
  }, [
    collection,
    filteredItems.length,
    activeSubCollectionTitle,
    activeCollectionMeta?.isShared,
  ]);

  const isLoadingFeed =
    isLoadingCollections || (!!activeCollectionId && isLoadingCollection);

  // Progressive infinite scroll: render in batches so large collections don't
  // decode dozens of videos/images at once, and distribute round-robin into
  // explicit columns so appending a batch never reflows existing cards.
  const feedScopeKey = [
    activeCollectionId ?? "",
    activeSubCollectionId ?? "",
    sort,
    activeTags.join("\0"),
    activePersonIds.join("\0"),
  ].join("|");

  const [pagination, setPagination] = useState({
    scopeKey: "",
    count: INITIAL_BATCH_SIZE,
  });

  const baseVisibleCount =
    pagination.scopeKey === feedScopeKey
      ? pagination.count
      : INITIAL_BATCH_SIZE;

  const visibleCount = Math.min(
    filteredItems.length,
    Math.max(baseVisibleCount, activeItemIndex >= 0 ? activeItemIndex + 4 : 0),
  );
  const hasMoreItems = visibleCount < filteredItems.length;
  const remainingCount = filteredItems.length - visibleCount;

  const loadMoreItems = useCallback(() => {
    setPagination((prev) => {
      const current =
        prev.scopeKey === feedScopeKey ? prev.count : INITIAL_BATCH_SIZE;
      return {
        scopeKey: feedScopeKey,
        count: Math.min(filteredItems.length, current + BATCH_INCREMENT),
      };
    });
  }, [feedScopeKey, filteredItems.length]);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMoreItems || isLoadingFeed) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMoreItems();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreItems, isLoadingFeed, loadMoreItems]);

  const masonryColumns = useMemo(() => {
    const cols: GalleryItem[][] = Array.from({ length: columnCount }, () => []);
    const slice = filteredItems.slice(0, visibleCount);
    for (let i = 0; i < slice.length; i++) {
      cols[i % columnCount]!.push(slice[i]!);
    }
    return cols;
  }, [filteredItems, visibleCount, columnCount]);

  return (
    <div className="min-h-dvh bg-background text-foreground flex">
      <GallerySidebar
        collections={collections ?? []}
        activeCollectionId={activeCollectionId}
        subCollections={collection?.children ?? []}
        activeSubCollectionId={activeSubCollectionId}
        onSelectCollection={handleSelectCollection}
        onSelectSubCollection={handleSelectSubCollection}
        isLoading={isLoadingCollections}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div
        className={cn(
          "flex-1 min-w-0 flex flex-col transition-[padding] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
          sidebarCollapsed ? "md:pl-0" : "md:pl-56",
        )}
      >
        <GalleryHeader
          collections={collections ?? []}
          activeCollectionId={activeCollectionId}
          title={collectionTitle}
          subCollections={collection?.children ?? []}
          activeSubCollectionId={activeSubCollectionId}
          activeSubCollectionTitle={activeSubCollectionTitle}
          onSelectCollection={handleSelectCollection}
          onJumpToSubCollection={handleJumpToSubCollection}
          subtitle={collectionSubtitle}
          tags={availableTags}
          activeTags={activeTags}
          onToggleTag={handleToggleTag}
          people={people}
          activePersonIds={activePersonIds}
          onTogglePerson={handleTogglePerson}
          onClearPeople={() => setActivePersonIds([])}
          onClearFilters={handleClearFilters}
          sort={sort}
          onSortChange={setSort}
          sidebarCollapsed={sidebarCollapsed}
          onExpandSidebar={() => setSidebarCollapsed(false)}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          isLoading={isLoadingFeed}
        />

        <main
          ref={feedMainRef}
          className="flex-1 overflow-x-clip px-4 md:px-8 pb-[calc(4rem+env(safe-area-inset-bottom,0px))] pt-2"
        >
          {isLoadingFeed ? (
            <GallerySkeleton columnCount={columnCount} />
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-28 text-center">
              <p className="text-sm font-medium text-foreground">
                {activeTags.length > 0 || activePersonIds.length > 0
                  ? "No items match these filters"
                  : activeSubCollectionId
                    ? "Nothing in this subcollection yet"
                    : "This collection is empty"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground max-w-xs">
                {activeTags.length > 0 || activePersonIds.length > 0
                  ? "Try clearing your filters or switching collections."
                  : "Press Ctrl+V (or ⌘V) anywhere to paste and save a link into this collection."}
              </p>
              {(activeSubCollectionId ||
                activeTags.length > 0 ||
                activePersonIds.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    handleClearFilters();
                    handleSelectSubCollection(null);
                  }}
                  className="mt-4 rounded-full bg-muted hover:bg-muted/80 px-4 py-1.5 text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  Show all items
                </button>
              )}
            </div>
          ) : (
            <>
              <motion.div
                ref={gridWrapperRef}
                className={cn(
                  "grid items-start",
                  columnCount >= 6 ? "gap-3" : "gap-4",
                )}
                style={{
                  gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                  transform: gridTransform,
                }}
              >
                {masonryColumns.map((colItems, colIdx) => (
                  <div key={colIdx} className="flex flex-col min-w-0">
                    {colItems.map((item) => (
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
                ))}
              </motion.div>

              {hasMoreItems && (
                <div
                  ref={sentinelRef}
                  className="flex items-center justify-center pt-6 pb-2"
                >
                  <button
                    type="button"
                    onClick={loadMoreItems}
                    className="rounded-full bg-zinc-200/65 hover:bg-zinc-200/95 dark:bg-muted/70 dark:hover:bg-muted px-4 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground active:scale-[0.97] transition-[transform,background-color,color] duration-150 cursor-pointer"
                  >
                    Load more ({remainingCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <AnimatePresence>
        {activeItem && (
          <GalleryItemDetail
            key="gallery-item-detail"
            item={activeItem}
            collectionTitle={collectionTitle}
            owner={getItemAuthor(activeItem)}
            sidebarCollapsed={sidebarCollapsed}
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
      </AnimatePresence>

      <AnimatePresence>
        {columnHudLabel && (
          <motion.div
            key="gallery-column-hud"
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-40 rounded-full bg-zinc-900/90 dark:bg-zinc-100/95 text-white dark:text-zinc-950 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium tabular-nums shadow-lg ring-1 ring-white/10 dark:ring-black/10"
          >
            {columnHudLabel}
          </motion.div>
        )}
      </AnimatePresence>

      <ShortcutsDialog />
      <SmoothCursor />
    </div>
  );
}

function GallerySkeleton({ columnCount }: { columnCount: number }) {
  const heights = [
    "h-56",
    "h-72",
    "h-44",
    "h-64",
    "h-52",
    "h-80",
    "h-48",
    "h-60",
    "h-56",
    "h-64",
    "h-48",
    "h-72",
    "h-52",
    "h-60",
  ];
  return (
    <div
      className={cn("grid items-start", columnCount >= 6 ? "gap-3" : "gap-4")}
      style={{
        gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
      }}
    >
      {Array.from({ length: columnCount }, (_, colIdx) => (
        <div key={colIdx} className="flex flex-col gap-4 min-w-0">
          {[0, 1].map((rowIdx) => {
            const h = heights[(colIdx * 2 + rowIdx) % heights.length];
            return (
              <div
                key={rowIdx}
                className={`rounded-2xl bg-muted/60 animate-pulse ${h}`}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
