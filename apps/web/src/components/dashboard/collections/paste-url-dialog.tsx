import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/components/ui/dropdown-menu";
import { Button } from "@repo/ui/components/ui/button";
import { FaviconSearch } from "@repo/ui/components/ui/favicon-search";
import { Kbd } from "@repo/ui/components/ui/kbd";
import { Check, ChevronDown, Hash, Plus } from "@repo/ui/icons";
import { toast } from "@repo/ui/components/ui/sonner";
import { cn } from "@repo/ui/lib/utils";
import { trpc, type RouterOutputs } from "~/lib/trpc";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { POPOVER_SURFACE } from "~/lib/ui-tokens";

type SubCollection = RouterOutputs["collections"]["getSubCollections"][number];

function isUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.includes(" ") || !trimmed.includes(".")) return false;
  try {
    const raw = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
    new URL(raw);
    return true;
  } catch {
    return false;
  }
}

function SubCollectionPill({
  sub,
  isSelected,
  onToggle,
}: {
  sub: SubCollection;
  isSelected: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <button
      type="button"
      title={sub.title}
      onClick={() => onToggle(sub.id)}
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors shrink-0 max-w-60 cursor-pointer",
        isSelected
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-muted-foreground hover:bg-muted/80",
      )}
    >
      {isSelected ? (
        <Check className="size-3.5 shrink-0" />
      ) : (
        <Hash className="size-3.5 shrink-0" />
      )}
      <span className="truncate">{sub.title}</span>
    </button>
  );
}

interface PasteUrlDialogProps {
  /** Active collection id when inside a collection; falls back to first available collection on home/dashboard. */
  collectionId?: string;
  /** Active subcollection id if currently viewing a subcollection. */
  activeSubCollectionId?: string | null;
  /** Optional controlled open state (e.g. when also triggered by a "+" button). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function PasteUrlDialog({
  collectionId,
  activeSubCollectionId = null,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: PasteUrlDialogProps) {
  const { data: userCollections } = useUserCollections();
  const collections = useMemo(() => userCollections ?? [], [userCollections]);

  // If viewing a collection that happens to be a subcollection, resolve its root parent when loaded
  const { data: activeCollectionData } = trpc.collections.get.useQuery(
    { id: collectionId ?? "" },
    { enabled: Boolean(collectionId), staleTime: 60 * 1000 },
  );

  const defaultRootCollectionId =
    activeCollectionData?.parentId ?? collectionId ?? collections[0]?.id;
  const defaultSubCollectionId =
    activeSubCollectionId ??
    (activeCollectionData?.parentId ? (collectionId ?? null) : null);

  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOnOpenChange) {
        controlledOnOpenChange(next);
      } else {
        setInternalOpen(next);
      }
    },
    [controlledOnOpenChange],
  );

  const [url, setUrl] = useState("");
  const [selectedRootId, setSelectedRootId] = useState<string | undefined>(
    defaultRootCollectionId,
  );
  const [selectedSubCollection, setSelectedSubCollection] = useState<
    string | null
  >(defaultSubCollectionId);

  const effectiveRootId = selectedRootId ?? defaultRootCollectionId;

  const { data: subCollectionsData } =
    trpc.collections.getSubCollections.useQuery(
      { parentId: effectiveRootId ?? "" },
      { enabled: open && Boolean(effectiveRootId) },
    );

  const subCollections = useMemo(
    () => subCollectionsData ?? [],
    [subCollectionsData],
  );

  const subCollectionsById = useMemo(
    () => new Map(subCollections.map((sub) => [sub.id, sub])),
    [subCollections],
  );

  const utils = trpc.useUtils();
  const { mutateAsync: createItem } = trpc.items.create.useMutation({
    meta: { skipGlobalError: true },
  });

  const selectedRootCollection = useMemo(
    () => collections.find((c) => c.id === effectiveRootId) ?? null,
    [collections, effectiveRootId],
  );

  const selection = useMemo(() => {
    const selectedSub = selectedSubCollection
      ? (subCollectionsById.get(selectedSubCollection) ?? null)
      : null;

    const rootTitle =
      selectedRootCollection?.title ??
      (effectiveRootId === collectionId
        ? activeCollectionData?.title
        : undefined) ??
      "Select collection";

    if (selectedSub) {
      return {
        rootCollectionId: effectiveRootId,
        targetCollectionId: selectedSub.id,
        targetCollectionTitle: selectedSub.title,
        rootTitle,
        subTitle: selectedSub.title,
        selectedSubId: selectedSub.id,
      };
    }

    return {
      rootCollectionId: effectiveRootId,
      targetCollectionId: effectiveRootId,
      targetCollectionTitle: rootTitle,
      rootTitle,
      subTitle: null,
      selectedSubId: null,
    };
  }, [
    selectedSubCollection,
    subCollectionsById,
    selectedRootCollection?.title,
    effectiveRootId,
    collectionId,
    activeCollectionData?.title,
  ]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        setSelectedRootId(defaultRootCollectionId);
        setSelectedSubCollection(defaultSubCollectionId);
      } else {
        setUrl("");
      }
      setOpen(nextOpen);
    },
    [defaultRootCollectionId, defaultSubCollectionId, setOpen],
  );

  const handlePaste = useCallback(
    (e: ClipboardEvent) => {
      if (!defaultRootCollectionId) return;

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

      const text = (
        e.clipboardData?.getData("text/plain") ||
        e.clipboardData?.getData("text") ||
        ""
      ).trim();

      if (isUrl(text)) {
        e.preventDefault();
        setUrl(text);
        setSelectedRootId(defaultRootCollectionId);
        setSelectedSubCollection(defaultSubCollectionId);
        setOpen(true);
      }
    },
    [defaultRootCollectionId, defaultSubCollectionId, setOpen],
  );

  useEffect(() => {
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [handlePaste]);

  const handleSelectRootCollection = useCallback(
    (nextRootId: string) => {
      setSelectedRootId(nextRootId);
      setSelectedSubCollection(
        nextRootId === defaultRootCollectionId ? defaultSubCollectionId : null,
      );
    },
    [defaultRootCollectionId, defaultSubCollectionId],
  );

  const handleToggleSub = useCallback((id: string) => {
    setSelectedSubCollection((prev) => (prev === id ? null : id));
  }, []);

  const handleSubmit = useCallback(() => {
    const trimmed = url.trim();
    if (!trimmed || !selection.targetCollectionId) return;

    const targetId = selection.targetCollectionId;
    const rootId = selection.rootCollectionId;
    const subId = selection.selectedSubId;

    setOpen(false);
    setUrl("");
    setSelectedSubCollection(null);

    toast.promise(
      (async () => {
        await createItem({
          url: trimmed,
          collectionId: targetId,
        });

        await Promise.all([
          utils.collections.getUserCollections.invalidate(),
          utils.collections.getCollectionsAndItemsCount.invalidate(),
          utils.items.getRecents.invalidate(),
          rootId
            ? utils.collections.get.invalidate({ id: rootId })
            : Promise.resolve(),
          subId
            ? utils.collections.get.invalidate({ id: subId })
            : Promise.resolve(),
        ]);
      })(),
      {
        loading: "Adding item...",
        success: "Item added successfully!",
        error: (err: Error) =>
          err?.message ? `Failed: ${err.message}` : "Failed to add item.",
      },
    );
  }, [
    url,
    createItem,
    selection.targetCollectionId,
    selection.rootCollectionId,
    selection.selectedSubId,
    setOpen,
    utils,
  ]);

  const addButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[calc(100%-2rem)] sm:max-w-md gap-5 top-[10%] translate-y-0 sm:top-1/2 sm:-translate-y-1/2"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          if (url.trim()) {
            addButtonRef.current?.focus();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
            const target = e.target as HTMLElement;
            if (
              target.tagName === "INPUT" ||
              target.tagName === "TEXTAREA" ||
              target.tagName === "BUTTON"
            ) {
              return;
            }
            e.preventDefault();
            handleSubmit();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle className="font-display font-normal inline-flex items-center gap-1.5 min-w-0">
            {collections.length > 1 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 -ml-1.5 hover:bg-muted/80 transition-colors cursor-pointer min-w-0 max-w-full"
                  >
                    <Hash className="size-4 shrink-0" />
                    <span className="truncate">{selection.rootTitle}</span>
                    <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  sideOffset={6}
                  className={cn(
                    "min-w-[200px] max-w-[280px] max-h-64 overflow-y-auto overscroll-contain",
                    POPOVER_SURFACE,
                  )}
                >
                  {collections.map((col) => {
                    const isSelected = col.id === effectiveRootId;
                    return (
                      <DropdownMenuItem
                        key={col.id}
                        onClick={() => handleSelectRootCollection(col.id)}
                        className="cursor-pointer rounded-xl px-2.5 py-2 text-[13px] font-sans flex items-center justify-between gap-3 focus:bg-zinc-100 dark:focus:bg-muted/80"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <Hash className="size-3.5 shrink-0 text-muted-foreground" />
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
                        </span>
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
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Hash className="size-4 shrink-0" />
                <span className="truncate">{selection.rootTitle}</span>
              </span>
            )}
            {selection.subTitle && (
              <span className="text-muted-foreground truncate">
                / {selection.subTitle}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        {/* URL input */}
        <FaviconSearch
          value={url}
          onChange={setUrl}
          onSearch={handleSubmit}
          placeholder="Paste or type a URL..."
          className="max-w-full"
        />

        {/* Sub-collection selection */}
        {subCollections.length > 0 ? (
          <div className="space-y-2 w-full min-w-0">
            <div className="flex gap-2 overflow-x-auto no-scrollbar w-full min-w-0">
              {subCollections.map((sub) => (
                <SubCollectionPill
                  key={sub.id}
                  sub={sub}
                  isSelected={selectedSubCollection === sub.id}
                  onToggle={handleToggleSub}
                />
              ))}
            </div>
          </div>
        ) : null}

        {/* Actions */}
        <DialogFooter className="flex-row gap-3 sm:justify-between">
          <Button variant="ghost" onClick={() => handleOpenChange(false)}>
            Cancel
            <Kbd>Esc</Kbd>
          </Button>
          <Button
            ref={addButtonRef}
            onClick={handleSubmit}
            disabled={!url.trim() || !selection.targetCollectionId}
            className="flex-1 gap-2 min-w-0"
          >
            <Plus className="shrink-0" />
            <span className="truncate">
              {selection.targetCollectionTitle
                ? `#${selection.targetCollectionTitle}`
                : "collection"}
            </span>
            <Kbd className="bg-muted/50 text-foreground shrink-0">⏎</Kbd>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
