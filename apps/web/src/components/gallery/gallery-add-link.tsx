import { useState } from "react";
import { Plus } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { PasteUrlDialog } from "~/components/dashboard/collections/paste-url-dialog";
import { KEYCAP_CLASS } from "~/lib/ui-tokens";
import type { GalleryCollection, GallerySubCollection } from "./types";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

interface GalleryAddLinkProps {
  collections?: GalleryCollection[];
  collectionId?: string;
  collectionTitle?: string;
  subCollections?: GallerySubCollection[];
  activeSubCollectionId?: string | null;
  className?: string;
}

export function GalleryAddLink({
  collections,
  collectionId,
  activeSubCollectionId = null,
  className,
}: GalleryAddLinkProps) {
  const [open, setOpen] = useState(false);
  const hasCollection = Boolean(collectionId || (collections?.length ?? 0) > 0);

  return (
    <>
      <button
        type="button"
        disabled={!hasCollection}
        onClick={() => setOpen(true)}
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

      <PasteUrlDialog
        collectionId={collectionId}
        activeSubCollectionId={activeSubCollectionId}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
