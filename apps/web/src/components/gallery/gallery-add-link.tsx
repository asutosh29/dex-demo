import { useCallback, useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import { Check, Link2, Loader2, Plus } from "@repo/ui/icons";
import { toast } from "@repo/ui/components/ui/sonner";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { KEYCAP_CLASS } from "~/lib/ui-tokens";
import type { GallerySubCollection } from "./types";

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
  collectionId: string | undefined;
  collectionTitle: string;
  subCollections: GallerySubCollection[];
  activeSubCollectionId: string | null;
  className?: string;
}

export function GalleryAddLink({
  collectionId,
  collectionTitle,
  subCollections,
  activeSubCollectionId,
  className,
}: GalleryAddLinkProps) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [selectedSubId, setSelectedSubId] = useState<string | null>(
    activeSubCollectionId,
  );

  const utils = trpc.useUtils();
  const { mutateAsync: createItem, isPending } = trpc.items.create.useMutation({
    meta: { skipGlobalError: true },
  });

  const openDialog = useCallback(
    (initialUrl = "") => {
      if (!collectionId) return;
      setUrl(initialUrl);
      setSelectedSubId(activeSubCollectionId);
      setOpen(true);
    },
    [collectionId, activeSubCollectionId],
  );

  // Global Cmd/Ctrl + V paste anywhere on /gallery (outside text inputs)
  useEffect(() => {
    if (!collectionId) return;

    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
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
  }, [collectionId, openDialog]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setUrl("");
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!collectionId || !isUrl(url) || isPending) return;

    const targetCollectionId = selectedSubId ?? collectionId;
    const normalized = normalizeUrl(url);
    const targetSubTitle = selectedSubId
      ? subCollections.find((s) => s.id === selectedSubId)?.title
      : undefined;
    const destinationLabel = targetSubTitle
      ? `${collectionTitle} / ${targetSubTitle}`
      : collectionTitle;

    setOpen(false);
    setUrl("");

    await toast.promise(
      createItem({ url: normalized, collectionId: targetCollectionId }).then(
        async () => {
          await Promise.all([
            utils.collections.get.invalidate({ id: collectionId }),
            utils.collections.getCollectionsAndItemsCount.invalidate(),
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

  const canSubmit = Boolean(collectionId) && isUrl(url) && !isPending;

  return (
    <>
      <button
        type="button"
        disabled={!collectionId}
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
                Add link to {collectionTitle}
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
              {subCollections.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Save to{" "}
                    <span className="text-foreground">{collectionTitle}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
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
                  {subCollections.length === 0 ? (
                    <>
                      Adding to{" "}
                      <span className="text-foreground font-medium">
                        {collectionTitle}
                      </span>
                    </>
                  ) : (
                    <span>Tip: paste any URL anywhere on this page</span>
                  )}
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
