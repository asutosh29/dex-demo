import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import { ArrowUpRight, Globe, Loader2, SearchIcon } from "@repo/ui/icons";
import { useDebounce } from "@repo/ui/hooks/use-debounce";
import { ScrollArea } from "@repo/ui/components/ui/scroll-area";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { getDomainFromUrl } from "~/lib/utils";

interface GallerySearchProps {
  activeCollectionId?: string;
  activeCollectionTitle?: string;
  className?: string;
}

export function GallerySearch({
  activeCollectionId,
  activeCollectionTitle,
  className,
}: GallerySearchProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"all" | "current">("all");
  const debouncedQuery = useDebounce(query, 200);

  const effectiveCollectionId =
    scope === "current" && activeCollectionId ? activeCollectionId : undefined;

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
      navigate(`/gallery/${targetCollectionId}?${params.toString()}`);
    } else {
      window.open(item.url, "_blank", "noopener,noreferrer");
    }
  };

  const trimmedQuery = query.trim();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search Dex"
        className={cn(
          "h-8 rounded-full pl-3 pr-3.5 inline-flex items-center gap-2 text-[13px] leading-none text-muted-foreground hover:text-foreground cursor-pointer transition-colors",
          "bg-zinc-200/65 hover:bg-zinc-200/95 dark:bg-muted/70 dark:hover:bg-muted",
          className,
        )}
      >
        <SearchIcon className="size-3.5 shrink-0" />
        <span className="hidden sm:inline leading-none">Search</span>
        <kbd className="hidden sm:inline-flex items-center ml-3 font-sans text-[11px] leading-none text-muted-foreground/70 tracking-wide">
          ⌘K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="p-0 border-0 rounded-2xl ring-1 ring-black/6 dark:ring-white/10 shadow-2xl bg-popover text-popover-foreground overflow-hidden max-w-xl"
        >
          <DialogHeader className="gap-0">
            <DialogTitle className="sr-only">Search Items</DialogTitle>
            <div className="flex h-12 items-center gap-2.5 px-4 border-b border-border/60">
              <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
              <input
                placeholder={
                  scope === "current" && activeCollectionTitle
                    ? `Search in ${activeCollectionTitle}...`
                    : "Search titles, tags, URLs, collections..."
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="placeholder:text-muted-foreground bg-transparent flex w-full h-full py-3 text-sm outline-hidden disabled:cursor-not-allowed disabled:opacity-50"
                autoFocus
              />
              {results && results.length > 0 && (
                <span className="shrink-0 rounded-full bg-zinc-200/70 dark:bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {results.length}
                </span>
              )}
            </div>

            {activeCollectionId && activeCollectionTitle && (
              <div className="flex items-center gap-1.5 px-4 py-2 border-b border-border/40 bg-muted/20">
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer",
                    scope === "all"
                      ? "bg-foreground text-background"
                      : "bg-zinc-200/65 text-zinc-700 hover:bg-zinc-200 dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted",
                  )}
                >
                  All collections
                </button>
                <button
                  type="button"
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
            )}
          </DialogHeader>

          <div className="h-[380px] w-full flex-1">
            {trimmedQuery.length === 0 ? (
              <div className="flex flex-col items-center justify-center w-full h-full text-center px-6">
                <SearchIcon className="size-9 text-muted-foreground/50 mb-3" />
                <p className="text-sm text-muted-foreground">
                  Search by title, tag, URL, description, or collection
                </p>
              </div>
            ) : isLoading ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : !results || results.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full px-6 text-center">
                <p className="text-sm text-muted-foreground">
                  No items found for &ldquo;{trimmedQuery}&rdquo;
                </p>
              </div>
            ) : (
              <ScrollArea className="h-full" type="auto">
                <div className="p-2 space-y-1">
                  {results.map((item) => {
                    const domain = getDomainFromUrl(item.url);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectResult(item)}
                        className="w-full flex items-start gap-3 p-2.5 rounded-xl text-left hover:bg-muted/70 transition-colors cursor-pointer group"
                      >
                        {/* Thumbnail or favicon */}
                        <div className="size-12 rounded-lg overflow-hidden bg-muted/70 shrink-0 flex items-center justify-center">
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
                              <span className="rounded-full bg-foreground/10 dark:bg-foreground/15 px-2 py-0.5 text-[10.5px] font-medium text-foreground">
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

                        <ArrowUpRight className="size-4 text-muted-foreground/50 group-hover:text-foreground shrink-0 self-center transition-colors" />
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
