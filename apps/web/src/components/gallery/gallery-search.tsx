import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@repo/ui/components/ui/command";
import {
  ArrowUpRight,
  Bookmark,
  CornerDownLeft,
  Folder,
  FolderOpen,
  Globe,
  LayoutGrid,
  Loader2,
  MessageSquare,
  Moon,
  SearchIcon,
  Settings,
  Sun,
  Users,
} from "@repo/ui/icons";
import { useDebounce } from "@repo/ui/hooks/use-debounce";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { getDomainFromUrl } from "~/lib/utils";
import { useTheme } from "~/components/providers/theme-provider";
import {
  DIALOG_SURFACE,
  FOOTER_KEYCAP_CLASS,
  KEYCAP_CLASS,
} from "~/lib/ui-tokens";
import {
  isBookmarkCollectionTitle,
  type GalleryCollection,
  type GallerySubCollection,
} from "./types";

interface GallerySearchProps {
  collections?: GalleryCollection[];
  subCollections?: GallerySubCollection[];
  activeCollectionId?: string;
  activeCollectionTitle?: string;
  activeSubCollectionId?: string | null;
  basePath?: "/gallery" | "/dashboard";
  dataTour?: string;
  onSelectCollection?: (collectionId: string) => void;
  onSelectSubCollection?: (
    collectionId: string,
    subCollectionId: string,
  ) => void;
  className?: string;
}

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function scoreMatch(text: string, query: string): number {
  const hay = text.toLowerCase();
  const q = query.toLowerCase();
  if (hay === q) return 3;
  if (hay.startsWith(q)) return 2;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => hay.includes(t))) return 1;
  return 0;
}

export function GallerySearch({
  collections = [],
  subCollections = [],
  activeCollectionId,
  activeCollectionTitle,
  activeSubCollectionId,
  basePath = "/gallery",
  dataTour,
  onSelectCollection,
  onSelectSubCollection,
  className,
}: GallerySearchProps) {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"all" | "current">("all");
  const debouncedQuery = useDebounce(query, 180);

  const effectiveCollectionId =
    scope === "current" && activeCollectionId ? activeCollectionId : undefined;

  const { data: allSubCollections } =
    trpc.collections.getAllSubCollections.useQuery(undefined, {
      enabled: open,
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
    });

  const { data: results, isLoading } = trpc.items.search.useQuery(
    {
      query: debouncedQuery,
      collectionId: effectiveCollectionId,
    },
    {
      enabled: open && debouncedQuery.trim().length > 0,
      staleTime: 0,
      refetchOnWindowFocus: false,
    },
  );

  const toggleOpen = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        toggleOpen();
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [toggleOpen]);

  const handleOpenChange = (newOpen: boolean) => {
    setOpen(newOpen);
    if (!newOpen) {
      setQuery("");
    }
  };

  const collectionTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of collections) {
      map.set(c.id, c.title);
    }
    return map;
  }, [collections]);

  // Merge all subcollections from server with the active collection's already-loaded subcollections
  const mergedSubCollections = useMemo(() => {
    const map = new Map<
      string,
      { id: string; title: string; parentId: string; parentTitle: string }
    >();

    if (activeCollectionId) {
      const parentTitle =
        activeCollectionTitle ??
        collectionTitleById.get(activeCollectionId) ??
        "";
      for (const sub of subCollections) {
        map.set(sub.id, {
          id: sub.id,
          title: sub.title,
          parentId: activeCollectionId,
          parentTitle,
        });
      }
    }

    for (const sub of allSubCollections ?? []) {
      if (map.has(sub.id)) continue;
      map.set(sub.id, {
        id: sub.id,
        title: sub.title,
        parentId: sub.parentId,
        parentTitle: collectionTitleById.get(sub.parentId) ?? "",
      });
    }

    return [...map.values()];
  }, [
    activeCollectionId,
    activeCollectionTitle,
    subCollections,
    allSubCollections,
    collectionTitleById,
  ]);

  const trimmedQuery = query.trim();

  const matchingCollections = useMemo(() => {
    const pool =
      scope === "current" && activeCollectionId
        ? collections.filter((c) => c.id === activeCollectionId)
        : collections;

    if (!trimmedQuery) {
      return pool;
    }

    return pool
      .map((c) => ({ c, score: scoreMatch(c.title, trimmedQuery) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.c.title.localeCompare(b.c.title))
      .map((entry) => entry.c);
  }, [collections, scope, activeCollectionId, trimmedQuery]);

  const matchingSubCollections = useMemo(() => {
    const pool =
      scope === "current" && activeCollectionId
        ? mergedSubCollections.filter((s) => s.parentId === activeCollectionId)
        : mergedSubCollections;

    if (!trimmedQuery) {
      // When empty, surface the current collection's subcollections for quick jumping
      return activeCollectionId
        ? pool.filter((s) => s.parentId === activeCollectionId).slice(0, 6)
        : [];
    }

    return pool
      .map((s) => ({
        s,
        score: Math.max(
          scoreMatch(s.title, trimmedQuery),
          scoreMatch(`${s.parentTitle} ${s.title}`, trimmedQuery),
        ),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.s.title.localeCompare(b.s.title))
      .map((entry) => entry.s);
  }, [mergedSubCollections, scope, activeCollectionId, trimmedQuery]);

  const handleSelectCollectionItem = (collectionId: string) => {
    setOpen(false);
    setQuery("");
    if (onSelectCollection) {
      onSelectCollection(collectionId);
    } else {
      navigate(`${basePath}/${collectionId}`);
    }
  };

  const handleSelectSubCollectionItem = (
    parentId: string,
    subCollectionId: string,
  ) => {
    setOpen(false);
    setQuery("");
    if (onSelectSubCollection) {
      onSelectSubCollection(parentId, subCollectionId);
    } else {
      navigate(
        `${basePath}/${parentId}?sub=${encodeURIComponent(subCollectionId)}`,
      );
    }
  };

  const handleSelectResult = (item: {
    id: string;
    url: string;
    collectionId: string | null;
    subCollectionId: string | null;
  }) => {
    setOpen(false);
    setQuery("");

    const targetCollectionId = item.collectionId ?? activeCollectionId;
    if (targetCollectionId) {
      const params = new URLSearchParams();
      if (item.subCollectionId) {
        params.set("sub", item.subCollectionId);
      }
      params.set("item", item.id);
      navigate(`${basePath}/${targetCollectionId}?${params.toString()}`);
    } else {
      window.open(item.url, "_blank", "noopener,noreferrer");
    }
  };

  const quickActions = useMemo(() => {
    const isDark = theme === "dark";
    const allActions = [
      {
        id: "new-chat",
        label: "New Chat",
        keywords: "chat assistant ai ask",
        icon: MessageSquare,
        run: () => navigate("/chat"),
      },
      {
        id: "open-gallery",
        label: basePath === "/gallery" ? "Dashboard Home" : "Gallery View",
        keywords:
          basePath === "/gallery" ? "dashboard home" : "gallery feed visual",
        icon: LayoutGrid,
        run: () =>
          navigate(basePath === "/gallery" ? "/dashboard" : "/gallery"),
      },
      {
        id: "settings",
        label: "Settings & MCP",
        keywords: "settings mcp api keys model keys preferences",
        icon: Settings,
        run: () => navigate("/settings/mcp"),
      },
      {
        id: "toggle-theme",
        label: isDark ? "Switch to Light Mode" : "Switch to Dark Mode",
        keywords: "theme dark light appearance mode",
        icon: isDark ? Sun : Moon,
        run: () => setTheme(isDark ? "light" : "dark"),
      },
    ];

    if (!trimmedQuery) {
      return allActions;
    }

    return allActions.filter(
      (action) =>
        scoreMatch(`${action.label} ${action.keywords}`, trimmedQuery) > 0,
    );
  }, [theme, setTheme, navigate, basePath, trimmedQuery]);

  const itemResults = trimmedQuery.length > 0 ? (results ?? []) : [];
  const hasCollections = matchingCollections.length > 0;
  const hasSubCollections = matchingSubCollections.length > 0;
  const hasItems = itemResults.length > 0;
  const hasActions = quickActions.length > 0;
  const showEmpty =
    trimmedQuery.length > 0 &&
    !isLoading &&
    !hasCollections &&
    !hasSubCollections &&
    !hasItems &&
    !hasActions;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search Dex"
        data-tour={dataTour}
        className={cn(
          "h-9 md:h-8 rounded-full px-2.5 sm:pl-2.5 sm:pr-1.5 inline-flex items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer active:scale-[0.97] transition-[transform,background-color,color] duration-150",
          "bg-background/90 border border-border/80 hover:bg-zinc-100/80 dark:bg-muted/50 dark:border-white/10 dark:hover:bg-muted/80",
          className,
        )}
      >
        <SearchIcon className="size-3.5 shrink-0" />
        <span className="hidden sm:inline-flex items-center gap-1">
          <kbd className={KEYCAP_CLASS}>{isMac ? "⌘" : "Ctrl"}</kbd>
          <kbd className={KEYCAP_CLASS}>K</kbd>
        </span>
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          className={cn(
            "p-0 gap-0 overflow-hidden w-[calc(100%-2rem)] sm:max-w-xl top-[8%] translate-y-0 sm:top-1/2 sm:-translate-y-1/2 max-h-[84dvh]",
            DIALOG_SURFACE,
          )}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Command Palette</DialogTitle>
            <DialogDescription>
              Jump to collections, subcollections, or search saved items.
            </DialogDescription>
          </DialogHeader>

          <Command
            shouldFilter={false}
            loop
            className="bg-transparent [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground/80 [&_[cmdk-group]]:px-1.5 [&_[cmdk-group]]:py-1.5"
          >
            <CommandInput
              value={query}
              onValueChange={setQuery}
              enterKeyHint="search"
              placeholder={
                scope === "current" && activeCollectionTitle
                  ? `Search in ${activeCollectionTitle}...`
                  : "Jump to a collection or search items..."
              }
              className="h-12 text-base sm:text-sm"
            />

            {activeCollectionId && activeCollectionTitle && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border/50 bg-muted/20">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setScope("all")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer shrink-0",
                      scope === "all"
                        ? "bg-foreground text-background"
                        : "bg-zinc-200/65 text-zinc-700 hover:bg-zinc-200 dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted",
                    )}
                  >
                    All collections
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setScope("current")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer truncate max-w-[220px]",
                      scope === "current"
                        ? "bg-foreground text-background"
                        : "bg-zinc-200/65 text-zinc-700 hover:bg-zinc-200 dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted",
                    )}
                  >
                    {activeCollectionTitle}
                  </button>
                </div>

                {trimmedQuery.length > 0 && isLoading && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground shrink-0">
                    <Loader2 className="size-3 animate-spin" />
                    Searching…
                  </span>
                )}
              </div>
            )}

            <CommandList className="max-h-[400px] min-h-[260px] scroll-py-2 overscroll-contain">
              {showEmpty && (
                <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                  <SearchIcon className="size-8 text-muted-foreground/40 mb-2.5" />
                  <p className="text-sm text-muted-foreground">
                    No collections or items found for &ldquo;{trimmedQuery}
                    &rdquo;
                  </p>
                </div>
              )}

              {hasCollections && (
                <CommandGroup heading="Collections">
                  {matchingCollections.map((col) => {
                    const isBookmark = isBookmarkCollectionTitle(col.title);
                    const isCurrent =
                      col.id === activeCollectionId && !activeSubCollectionId;
                    return (
                      <CommandItem
                        key={col.id}
                        value={`collection:${col.id}`}
                        onSelect={() => handleSelectCollectionItem(col.id)}
                        className="group rounded-xl px-2.5 py-2 cursor-pointer data-[selected=true]:bg-zinc-200/70 dark:data-[selected=true]:bg-muted/80 data-[selected=true]:text-foreground"
                      >
                        <span className="size-7 rounded-lg bg-zinc-200/60 dark:bg-muted/70 flex items-center justify-center shrink-0 text-muted-foreground group-data-[selected=true]:text-foreground">
                          {isBookmark ? (
                            <Bookmark className="size-3.5" />
                          ) : col.isShared ? (
                            <Users className="size-3.5" />
                          ) : (
                            <Folder className="size-3.5" />
                          )}
                        </span>
                        <span className="flex-1 min-w-0 truncate text-[13.5px] font-medium">
                          {col.title}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {isCurrent ? (
                            <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                              Current
                            </span>
                          ) : col.isShared ? (
                            <span className="text-[11px] text-muted-foreground">
                              Shared
                            </span>
                          ) : null}
                          <CornerDownLeft className="size-3.5 text-muted-foreground/70 opacity-0 group-data-[selected=true]:opacity-100 transition-opacity" />
                        </span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}

              {hasCollections && hasSubCollections && (
                <CommandSeparator className="my-1 bg-border/50" />
              )}

              {hasSubCollections && (
                <CommandGroup
                  heading={
                    trimmedQuery
                      ? "Subcollections"
                      : activeCollectionTitle
                        ? `Subcollections in ${activeCollectionTitle}`
                        : "Subcollections"
                  }
                >
                  {matchingSubCollections.map((sub) => {
                    const isCurrent =
                      sub.parentId === activeCollectionId &&
                      sub.id === activeSubCollectionId;
                    return (
                      <CommandItem
                        key={sub.id}
                        value={`subcollection:${sub.parentId}:${sub.id}`}
                        onSelect={() =>
                          handleSelectSubCollectionItem(sub.parentId, sub.id)
                        }
                        className="group rounded-xl px-2.5 py-2 cursor-pointer data-[selected=true]:bg-zinc-200/70 dark:data-[selected=true]:bg-muted/80 data-[selected=true]:text-foreground"
                      >
                        <span className="size-7 rounded-lg bg-zinc-200/60 dark:bg-muted/70 flex items-center justify-center shrink-0 text-muted-foreground group-data-[selected=true]:text-foreground">
                          <FolderOpen className="size-3.5" />
                        </span>
                        <div className="flex-1 min-w-0 flex items-baseline gap-1.5">
                          <span className="truncate text-[13.5px] font-medium">
                            {sub.title}
                          </span>
                          {sub.parentTitle && trimmedQuery && (
                            <span className="truncate text-[11.5px] text-muted-foreground">
                              in {sub.parentTitle}
                            </span>
                          )}
                        </div>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {isCurrent && (
                            <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                              Current
                            </span>
                          )}
                          <CornerDownLeft className="size-3.5 text-muted-foreground/70 opacity-0 group-data-[selected=true]:opacity-100 transition-opacity" />
                        </span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}

              {(hasCollections || hasSubCollections) &&
                (hasItems || (trimmedQuery.length > 0 && isLoading)) && (
                  <CommandSeparator className="my-1 bg-border/50" />
                )}

              {trimmedQuery.length > 0 && isLoading && !hasItems && (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  <span>Searching items…</span>
                </div>
              )}

              {hasItems && (
                <CommandGroup heading={`Items (${itemResults.length})`}>
                  {itemResults.map((item) => {
                    const domain = getDomainFromUrl(item.url);
                    return (
                      <CommandItem
                        key={item.id}
                        value={`item:${item.id}`}
                        onSelect={() => handleSelectResult(item)}
                        className="group rounded-xl px-2.5 py-2.5 items-start gap-3 cursor-pointer data-[selected=true]:bg-zinc-200/70 dark:data-[selected=true]:bg-muted/80 data-[selected=true]:text-foreground"
                      >
                        <div className="size-11 rounded-lg overflow-hidden bg-muted/70 shrink-0 flex items-center justify-center">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt=""
                              className="size-full object-cover"
                              loading="lazy"
                            />
                          ) : item.favicon ? (
                            <img
                              src={item.favicon}
                              alt=""
                              className="size-5 object-contain"
                            />
                          ) : (
                            <Globe className="size-4 text-muted-foreground" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-[13.5px] font-medium text-foreground truncate">
                              {item.title || domain}
                            </p>
                            <span className="text-[11px] text-muted-foreground/80 shrink-0">
                              {domain}
                            </span>
                          </div>

                          {item.tldr && (
                            <p className="text-xs text-muted-foreground line-clamp-1">
                              {item.tldr}
                            </p>
                          )}

                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            {item.collectionTitle && (
                              <span className="rounded-full bg-foreground/10 dark:bg-foreground/15 px-2 py-0.5 text-[10.5px] font-medium text-foreground max-w-[180px] truncate">
                                {item.collectionTitle}
                                {item.subCollectionTitle
                                  ? ` / ${item.subCollectionTitle}`
                                  : ""}
                              </span>
                            )}
                            {item.tags?.slice(0, 3).map((tag: string) => (
                              <span
                                key={tag}
                                className="rounded-full bg-zinc-200/70 dark:bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>

                        <ArrowUpRight className="size-4 text-muted-foreground/50 group-data-[selected=true]:text-foreground shrink-0 self-center transition-colors" />
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}

              {hasActions && (
                <>
                  {(hasCollections || hasSubCollections || hasItems) && (
                    <CommandSeparator className="my-1 bg-border/50" />
                  )}
                  <CommandGroup heading="Quick Actions">
                    {quickActions.map((action) => {
                      const Icon = action.icon;
                      return (
                        <CommandItem
                          key={action.id}
                          value={`action:${action.id}`}
                          onSelect={() => {
                            setOpen(false);
                            setQuery("");
                            action.run();
                          }}
                          className="group rounded-xl px-2.5 py-2 cursor-pointer data-[selected=true]:bg-zinc-200/70 dark:data-[selected=true]:bg-muted/80 data-[selected=true]:text-foreground"
                        >
                          <span className="size-7 rounded-lg bg-zinc-200/60 dark:bg-muted/70 flex items-center justify-center shrink-0 text-muted-foreground group-data-[selected=true]:text-foreground">
                            <Icon className="size-3.5" />
                          </span>
                          <span className="flex-1 min-w-0 truncate text-[13.5px] font-medium">
                            {action.label}
                          </span>
                          <CornerDownLeft className="size-3.5 text-muted-foreground/70 opacity-0 group-data-[selected=true]:opacity-100 transition-opacity" />
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </>
              )}
            </CommandList>

            <div className="hidden sm:flex items-center justify-between gap-3 px-3.5 py-2 border-t border-border/50 bg-muted/20 text-[11px] text-muted-foreground">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className={FOOTER_KEYCAP_CLASS}>↑</kbd>
                  <kbd className={FOOTER_KEYCAP_CLASS}>↓</kbd>
                  <span>Navigate</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className={FOOTER_KEYCAP_CLASS}>↵</kbd>
                  <span>Open</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className={FOOTER_KEYCAP_CLASS}>Esc</kbd>
                  <span>Close</span>
                </span>
              </div>
              {trimmedQuery.length > 0 && hasItems && (
                <span className="tabular-nums text-muted-foreground/80">
                  {itemResults.length}{" "}
                  {itemResults.length === 1 ? "item" : "items"}
                </span>
              )}
            </div>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
