import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import { toast } from "@repo/ui/components/ui/sonner";
import { trpc } from "~/lib/trpc";
import type { AnyCollectionItem } from "~/components/dashboard/collections/use-collection-item";
import type { ToolItem } from "./tools";

const PreviewDialog = lazy(
  () =>
    import("~/components/dashboard/collections/collection-card/preview-dialog"),
);

type Open = { item: AnyCollectionItem; collectionId: string };

/**
 * Opens an item from a tool's output in the same preview as the dashboard.
 *
 * The tool's item is a slim view (no creator, favicon or image), so the full
 * item is read from a collection it sits in: the root of its first
 * placement, whose items include its sub-collections', else the placement
 * itself. Previewing it against that collection also keeps edits made in
 * the preview in sync with the dashboard. An item we can't load that way
 * opens its page instead.
 */
export function useItemPreview(): {
  openItem: (item: ToolItem) => void;
  preview: ReactNode;
} {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState<Open | null>(null);

  const openItem = useCallback(
    async (item: ToolItem) => {
      const placement = item.placements?.[0];
      const candidates = placement
        ? [placement.parent?.id, placement.id].filter(
            (id): id is string => !!id,
          )
        : [];
      for (const collectionId of candidates) {
        try {
          const collection = await utils.collections.get.fetch({
            id: collectionId,
          });
          const full = collection.items.find((i) => i.id === item.id);
          if (full) {
            setOpen({ item: full, collectionId });
            return;
          }
        } catch {
          // Not accessible or gone: try the next one.
        }
      }
      if (item.url) window.open(item.url, "_blank", "noopener");
      else toast.error("Couldn't open that item");
    },
    [utils],
  );

  const preview = open && (
    <Suspense fallback={null}>
      <PreviewDialog
        open
        onOpenChange={(o: boolean) => !o && setOpen(null)}
        item={open.item}
        collectionId={open.collectionId}
      />
    </Suspense>
  );

  return { openItem, preview };
}
