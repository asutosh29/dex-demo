import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Bookmark,
  Check,
  Folder,
  Link2,
  Loader2,
  Users,
  X,
} from "@repo/ui/icons";
import { toast } from "@repo/ui/components/ui/sonner";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import {
  isBookmarkCollectionTitle,
  type GalleryCollection,
} from "~/components/gallery/types";

const LAST_COLLECTION_KEY = "dex-last-share-collection";
const URL_IN_TEXT_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function extractSharedUrl(
  rawUrl: string | null,
  rawText: string | null,
): string {
  if (rawUrl && isValidHttpUrl(rawUrl)) {
    return rawUrl.trim();
  }
  if (rawText) {
    const match = rawText.match(URL_IN_TEXT_REGEX);
    if (match) {
      const cleaned = match[0].replace(/[.,);:!?]+$/, "");
      if (isValidHttpUrl(cleaned)) return cleaned;
    }
  }
  return (rawUrl ?? "").trim();
}

function readLastCollectionId(): string | null {
  try {
    return localStorage.getItem(LAST_COLLECTION_KEY);
  } catch {
    return null;
  }
}

export default function ShareTarget() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const utils = trpc.useUtils();

  const sharedTitle = searchParams.get("title")?.trim() || "";
  const initialUrl = useMemo(
    () => extractSharedUrl(searchParams.get("url"), searchParams.get("text")),
    [searchParams],
  );

  const [url, setUrl] = useState(initialUrl);
  const [chosenCollectionId, setChosenCollectionId] = useState<string | null>(
    readLastCollectionId,
  );
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);

  const { data: collections = [], isLoading: isLoadingCollections } =
    useUserCollections();

  // Resolve to a valid collection (user choice → last used → first collection)
  const activeCollectionId = useMemo(() => {
    if (collections.length === 0) return undefined;
    if (
      chosenCollectionId &&
      collections.some((c: GalleryCollection) => c.id === chosenCollectionId)
    ) {
      return chosenCollectionId;
    }
    return collections[0]?.id;
  }, [collections, chosenCollectionId]);

  const { data: subCollections = [] } =
    trpc.collections.getSubCollections.useQuery(
      { parentId: activeCollectionId ?? "" },
      {
        enabled: !!activeCollectionId,
        staleTime: 60 * 1000,
      },
    );

  const { mutateAsync: createItem, isPending } =
    trpc.items.create.useMutation();

  const activeCollection = collections.find(
    (c: GalleryCollection) => c.id === activeCollectionId,
  );
  const canSave =
    Boolean(activeCollectionId) && isValidHttpUrl(url) && !isPending;

  const handleSelectCollection = (id: string) => {
    setChosenCollectionId(id);
    setSelectedSubId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || !activeCollectionId) return;

    const targetCollectionId = selectedSubId ?? activeCollectionId;
    const targetSub = subCollections.find((s) => s.id === selectedSubId);
    const targetLabel = targetSub
      ? `${activeCollection?.title ?? "collection"} / ${targetSub.title}`
      : (activeCollection?.title ?? "collection");

    try {
      localStorage.setItem(LAST_COLLECTION_KEY, activeCollectionId);
    } catch {
      // Ignore storage errors
    }

    try {
      await toast.promise(
        createItem({ url: url.trim(), collectionId: targetCollectionId }).then(
          async () => {
            await Promise.all([
              utils.collections.get.invalidate({ id: activeCollectionId }),
              selectedSubId
                ? utils.collections.get.invalidate({ id: selectedSubId })
                : Promise.resolve(),
              utils.collections.getUserCollections.invalidate(),
              utils.collections.getCollectionsAndItemsCount.invalidate(),
              utils.items.getRecents.invalidate(),
            ]);
          },
        ),
        {
          loading: `Saving to ${targetLabel}...`,
          success: `Saved to ${targetLabel}`,
          error: "Could not save link",
        },
      );

      const nextUrl = selectedSubId
        ? `/gallery/${activeCollectionId}?sub=${encodeURIComponent(selectedSubId)}`
        : `/gallery/${activeCollectionId}`;
      navigate(nextUrl, { replace: true });
    } catch {
      // Toast already displays error state
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col sm:items-center sm:justify-center px-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md flex flex-col flex-1 sm:flex-initial rounded-2xl bg-popover text-popover-foreground ring-1 ring-black/6 dark:ring-white/10 shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-border/60">
          <div className="flex items-center gap-2.5">
            <div className="size-7 rounded-lg bg-foreground text-background flex items-center justify-center shrink-0">
              <img
                src="/logo.svg"
                alt="Dex"
                className="size-3.5 invert-0 dark:invert"
              />
            </div>
            <h1 className="text-[15px] font-semibold tracking-tight">
              Save to Dex
            </h1>
          </div>

          <button
            type="button"
            onClick={() => navigate("/gallery", { replace: true })}
            aria-label="Cancel"
            className="size-8 rounded-full bg-zinc-200/65 hover:bg-zinc-200 dark:bg-muted/70 dark:hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center active:scale-[0.95] transition-[transform,background-color,color] duration-150 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* URL input */}
        <div className="px-4 py-3 border-b border-border/50 space-y-1.5">
          <div className="flex items-center gap-2.5 rounded-xl bg-zinc-200/50 dark:bg-muted/55 px-3 h-11">
            <Link2 className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="done"
              placeholder="Paste a URL..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full bg-transparent text-base sm:text-sm outline-hidden placeholder:text-muted-foreground"
            />
          </div>
          {sharedTitle && (
            <p className="text-xs text-muted-foreground truncate px-1">
              {sharedTitle}
            </p>
          )}
        </div>

        {/* Collection picker */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4 max-h-[55dvh]">
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">
              Collection
            </p>

            {isLoadingCollections ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </div>
            ) : collections.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">
                No collections yet. Create one in Dex first.
              </p>
            ) : (
              <div className="space-y-1">
                {collections.map((col: GalleryCollection) => {
                  const isSelected = col.id === activeCollectionId;
                  const isBookmark = isBookmarkCollectionTitle(col.title);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => handleSelectCollection(col.id)}
                      className={cn(
                        "w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] transition-colors cursor-pointer active:scale-[0.99]",
                        isSelected
                          ? "bg-foreground text-background font-medium"
                          : "bg-zinc-200/45 hover:bg-zinc-200/80 dark:bg-muted/45 dark:hover:bg-muted/80 text-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "size-6 rounded-md flex items-center justify-center shrink-0",
                          isSelected
                            ? "bg-background/15 text-background"
                            : "bg-background/60 text-muted-foreground",
                        )}
                      >
                        {isBookmark ? (
                          <Bookmark className="size-3.5" />
                        ) : col.isShared ? (
                          <Users className="size-3.5" />
                        ) : (
                          <Folder className="size-3.5" />
                        )}
                      </span>
                      <span className="flex-1 min-w-0 truncate">
                        {col.title}
                      </span>
                      {isSelected && (
                        <Check className="size-4 shrink-0" strokeWidth={2.25} />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {subCollections.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-muted-foreground">
                Subcollection (optional)
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {subCollections.map((sub) => {
                  const isSelected = selectedSubId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      title={sub.title}
                      onClick={() =>
                        setSelectedSubId(isSelected ? null : sub.id)
                      }
                      className={cn(
                        "inline-flex max-w-full items-center gap-1 rounded-full h-8 px-3 text-xs font-medium transition-colors cursor-pointer active:scale-[0.97]",
                        isSelected
                          ? "bg-foreground text-background"
                          : "bg-zinc-200/65 text-zinc-700 hover:bg-zinc-200 dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground",
                      )}
                    >
                      {isSelected && (
                        <Check className="size-3 shrink-0" strokeWidth={2} />
                      )}
                      <span className="truncate">{sub.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Save CTA */}
        <div className="p-4 border-t border-border/50 bg-muted/15">
          <button
            type="submit"
            disabled={!canSave}
            className="w-full h-11 rounded-full bg-foreground text-background text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none transition-[transform,opacity] duration-150 cursor-pointer"
          >
            {isPending && <Loader2 className="size-4 animate-spin" />}
            <span>
              {isPending
                ? "Saving..."
                : activeCollection
                  ? `Save to ${activeCollection.title}`
                  : "Save link"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
