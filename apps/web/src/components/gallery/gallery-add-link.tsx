import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/components/ui/dropdown-menu";
import {
  Bookmark,
  Check,
  ChevronDown,
  Folder,
  Link2,
  Loader2,
  Plus,
  Users,
} from "@repo/ui/icons";
import { toast } from "@repo/ui/components/ui/sonner";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import {
  CONTROL_SURFACE,
  KEYCAP_CLASS,
  POPOVER_SURFACE,
} from "~/lib/ui-tokens";
import {
  isBookmarkCollectionTitle,
  type GalleryCollection,
  type GallerySubCollection,
} from "./types";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function isUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes(" ") || !trimmed.includes(".")) {
    return false;
  }
  try {
    const raw = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
    new URL(raw);
    return true;
  } catch {
    return false;
  }
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

interface GalleryAddLinkProps {
  collections?: GalleryCollection[];
  collectionId?: string;
  collectionTitle?: string;
  subCollections?: GallerySubCollection[];
  activeSubCollectionId?: string | null;
  className?: string;
}

export function GalleryAddLink({
  collections: collectionsProp,
  collectionId,
  collectionTitle,
  subCollections: subCollectionsProp,
  activeSubCollectionId = null,
  className,
}: GalleryAddLinkProps) {
  const { data: fetchedCollections } = useUserCollections();
  const collections = useMemo(
    () => collectionsProp ?? fetchedCollections ?? [],
    [collectionsProp, fetchedCollections],
  );

  // Default to the current collection when inside one, otherwise the first available collection.
  const defaultCollectionId = collectionId ?? collections[0]?.id;

  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [selectedCollectionId, setSelectedCollectionId] = useState<
    string | undefined
  >(defaultCollectionId);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(
    activeSubCollectionId,
  );

  const effectiveCollectionId = selectedCollectionId ?? defaultCollectionId;

  const selectedCollection = useMemo(
    () => collections.find((c) => c.id === effectiveCollectionId),
    [collections, effectiveCollectionId],
  );

  const effectiveCollectionTitle =
    selectedCollection?.title ??
    (effectiveCollectionId === collectionId ? collectionTitle : undefined) ??
    "Collection";

  const isUsingInitialCollection =
    Boolean(collectionId) &&
    effectiveCollectionId === collectionId &&
    subCollectionsProp !== undefined;

  const { data: fetchedSubCollections } =
    trpc.collections.getSubCollections.useQuery(
      { parentId: effectiveCollectionId ?? "" },
      {
        enabled:
          open && Boolean(effectiveCollectionId) && !isUsingInitialCollection,
        staleTime: 60 * 1000,
      },
    );

  const subCollections = useMemo(
    () =>
      isUsingInitialCollection
        ? (subCollectionsProp ?? [])
        : (fetchedSubCollections ?? []),
    [isUsingInitialCollection, subCollectionsProp, fetchedSubCollections],
  );

  const utils = trpc.useUtils();
  const { mutateAsync: createItem, isPending } = trpc.items.create.useMutation({
    meta: { skipGlobalError: true },
  });

  const openDialog = useCallback(
    (initialUrl = "") => {
      if (!defaultCollectionId) return;
      setUrl(initialUrl);
      setSelectedCollectionId(defaultCollectionId);
      setSelectedSubId(collectionId ? activeSubCollectionId : null);
      setOpen(true);
    },
    [defaultCollectionId, collectionId, activeSubCollectionId],
  );

  // Global Cmd/Ctrl + V paste anywhere (outside text inputs)
  useEffect(() => {
    if (!defaultCollectionId) return;

    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest('[contenteditable="true"], [role="textbox"]'))
      ) {
        return;
      }

      const pasted = (
        e.clipboardData?.getData("text/plain") ||
        e.clipboardData?.getData("text") ||
        ""
      ).trim();

      if (!isUrl(pasted)) return;

      e.preventDefault();
      openDialog(pasted);
    };

    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [defaultCollectionId, openDialog]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setUrl("");
    }
  };

  const handleSelectCollection = (nextId: string) => {
    setSelectedCollectionId(nextId);
    setSelectedSubId(nextId === collectionId ? activeSubCollectionId : null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!effectiveCollectionId || !isUrl(url) || isPending) return;

    const rootCollectionId = effectiveCollectionId;
    const targetCollectionId = selectedSubId ?? rootCollectionId;
    const normalized = normalizeUrl(url);
    const targetSubTitle = selectedSubId
      ? subCollections.find((s) => s.id === selectedSubId)?.title
      : undefined;
    const destinationLabel = targetSubTitle
      ? `${effectiveCollectionTitle} / ${targetSubTitle}`
      : effectiveCollectionTitle;

    setOpen(false);
    setUrl("");

    await toast.promise(
      createItem({ url: normalized, collectionId: targetCollectionId }).then(
        async () => {
          await Promise.all([
            utils.collections.get.invalidate({ id: rootCollectionId }),
            utils.collections.getCollectionsAndItemsCount.invalidate(),
            utils.items.getRecents.invalidate(),
          ]);
        },
      ),
      {
        loading: `Saving to ${destinationLabel}...`,
        success: `Saved to ${destinationLabel}`,
        error: "Could not save link",
      },
    );
  };

  const canSubmit = Boolean(effectiveCollectionId) && isUrl(url) && !isPending;

  return (
    <>
      <button
        type="button"
        disabled={!defaultCollectionId}
        onClick={() => openDialog("")}
        aria-label="Add link"
        title={`Add link (${isMac ? "⌘" : "Ctrl"}+V anywhere)`}
        className={cn(
          "h-9 md:h-8 rounded-full px-2.5 sm:pl-2.5 sm:pr-1.5 inline-flex items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer active:scale-[0.97] shrink-0 transition-[transform,background-color,color] duration-150 disabled:opacity-40 disabled:pointer-events-none",
          "bg-background/90 border border-border/80 hover:bg-zinc-100/80 dark:bg-muted/50 dark:border-white/10 dark:hover:bg-muted/80",
          className,
        )}
      >
        <Plus className="size-3.5 shrink-0" strokeWidth={1.75} />
        <span className="hidden sm:inline-flex items-center gap-1">
          <kbd className={KEYCAP_CLASS}>{isMac ? "⌘" : "Ctrl"}</kbd>
          <kbd className={KEYCAP_CLASS}>V</kbd>
        </span>
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="p-0 border-0 rounded-2xl ring-1 ring-black/6 dark:ring-white/10 shadow-2xl bg-popover text-popover-foreground overflow-hidden w-[calc(100%-2rem)] sm:max-w-md top-[10%] translate-y-0 sm:top-1/2 sm:-translate-y-1/2 max-h-[84dvh]"
        >
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle className="sr-only">
                Add link to {effectiveCollectionTitle}
              </DialogTitle>
              <div className="flex h-12 items-center gap-2.5 px-4 border-b border-border/60">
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
                  className="placeholder:text-muted-foreground bg-transparent flex w-full h-full py-3 text-base sm:text-sm outline-hidden"
                  autoFocus
                />
              </div>
            </DialogHeader>

            <div className="p-4 space-y-4">
              {/* Collection selector (defaults to current collection or first available) */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-muted-foreground shrink-0">
                  Save to
                </span>

                {collections.length > 1 ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full h-8 px-3 text-xs font-medium text-foreground max-w-[240px] cursor-pointer active:scale-[0.97] transition-[transform,background-color] duration-150",
                          CONTROL_SURFACE,
                        )}
                      >
                        <CollectionIcon collection={selectedCollection} />
                        <span className="truncate">
                          {effectiveCollectionTitle}
                        </span>
                        <ChevronDown
                          className="size-3.5 shrink-0 text-muted-foreground"
                          strokeWidth={1.75}
                        />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      sideOffset={6}
                      className={cn(
                        "min-w-[210px] max-w-[280px] max-h-64 overflow-y-auto overscroll-contain",
                        POPOVER_SURFACE,
                      )}
                    >
                      {collections.map((col) => {
                        const isSelected = col.id === effectiveCollectionId;
                        return (
                          <DropdownMenuItem
                            key={col.id}
                            onClick={() => handleSelectCollection(col.id)}
                            className="cursor-pointer rounded-xl px-2.5 py-2 text-[13px] flex items-center justify-between gap-3 focus:bg-zinc-100 dark:focus:bg-muted/80"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CollectionIcon collection={col} />
                              <span
                                className={cn(
                                  "truncate",
                                  isSelected
                                    ? "text-foreground font-medium"
                                    : "text-foreground/85",
                                )}
                              >
                                {col.title}
                              </span>
                            </div>
                            {isSelected && (
                              <Check
                                className="size-3.5 text-foreground shrink-0"
                                strokeWidth={2}
                              />
                            )}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground truncate max-w-[240px]">
                    <CollectionIcon collection={selectedCollection} />
                    <span className="truncate">{effectiveCollectionTitle}</span>
                  </span>
                )}
              </div>

              {subCollections.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Subcollection{" "}
                    <span className="text-muted-foreground/70">(optional)</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto overscroll-contain">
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
                            "inline-flex max-w-full items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                            isSelected
                              ? "bg-foreground text-background"
                              : "bg-zinc-200/65 text-zinc-700 hover:bg-zinc-200 dark:bg-muted/70 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground",
                          )}
                        >
                          {isSelected && (
                            <Check
                              className="size-3 shrink-0"
                              strokeWidth={2}
                            />
                          )}
                          <span className="truncate">{sub.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <p className="text-xs text-muted-foreground truncate">
                  Tip: paste any URL anywhere ({isMac ? "⌘" : "Ctrl"}+V)
                </p>

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-foreground text-background hover:opacity-90 disabled:opacity-35 disabled:pointer-events-none px-4 py-1.5 text-xs font-medium transition-opacity cursor-pointer"
                >
                  {isPending && <Loader2 className="size-3.5 animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CollectionIcon({
  collection,
}: {
  collection: GalleryCollection | undefined;
}) {
  if (collection && isBookmarkCollectionTitle(collection.title)) {
    return <Bookmark className="size-3.5 shrink-0 text-muted-foreground" />;
  }
  if (collection?.isShared) {
    return <Users className="size-3.5 shrink-0 text-muted-foreground" />;
  }
  return <Folder className="size-3.5 shrink-0 text-muted-foreground" />;
}
