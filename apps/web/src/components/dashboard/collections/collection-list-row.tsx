import { lazy, Suspense, memo, useState } from "react";
import {
  ArrowUpRight,
  Globe,
  Hash,
  MoreHorizontal,
  Trash2,
} from "@repo/ui/icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/components/ui/dropdown-menu";
import { cn } from "@repo/ui/lib/utils";
import { getDomainFromUrl } from "~/lib/utils";
import { POPOVER_SURFACE, TAG_PILL_CLASS } from "~/lib/ui-tokens";
import { useCollectionItem } from "./use-collection-item";
import type { AnyCollectionItem } from "./use-collection-item";

const PreviewDialog = lazy(() => import("./collection-card/preview-dialog"));

interface CollectionListRowProps {
  item: AnyCollectionItem;
  collectionId?: string;
  onSelect?: () => void;
  className?: string;
}

export const CollectionListRow = memo(function CollectionListRow({
  item,
  collectionId,
  onSelect,
  className,
}: CollectionListRowProps) {
  const {
    draggable: { attributes, listeners, setNodeRef, isDragging },
    dialog: { open: dialogOpen, onOpenChange: setDialogOpen, handleOpen },
    actions: { handleDelete },
  } = useCollectionItem({ item, collectionId });

  const [thumbFailed, setThumbFailed] = useState(false);
  const domain = getDomainFromUrl(item.url);

  const formatDate = (date: Date | string) => {
    const d = new Date(date);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const handleRowClick = () => {
    if (isDragging) return;
    if (onSelect) {
      onSelect();
    } else {
      handleOpen();
    }
  };

  return (
    <>
      <div
        ref={collectionId ? setNodeRef : undefined}
        {...(collectionId ? attributes : {})}
        {...(collectionId ? listeners : {})}
        onClick={handleRowClick}
        className={cn(
          "group flex items-center gap-3.5 py-2.5 px-3 rounded-2xl transition-colors duration-150",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-zinc-200/45 dark:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/50",
          collectionId
            ? "cursor-grab active:cursor-grabbing"
            : "cursor-pointer",
          collectionId && isDragging && "opacity-50 scale-[0.98]",
          className,
        )}
      >
        {/* Thumbnail / Favicon tile */}
        <div className="size-10 rounded-xl overflow-hidden bg-muted/70 ring-1 ring-inset ring-black/6 dark:ring-white/10 shrink-0 flex items-center justify-center">
          {item.image && !thumbFailed ? (
            <img
              src={item.image}
              alt=""
              loading="lazy"
              onError={() => setThumbFailed(true)}
              className="size-full object-cover"
            />
          ) : item.favicon ? (
            <img src={item.favicon} alt="" className="size-4 object-contain" />
          ) : (
            <Globe className="size-4 text-muted-foreground" />
          )}
        </div>

        {/* Title & domain */}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="truncate text-[13.5px] font-medium text-foreground">
            {item.title || domain}
          </p>
          <p className="truncate text-xs text-muted-foreground">{domain}</p>
        </div>

        {/* Subcollection & tags */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0 max-w-sm">
          {item.subCollection && (
            <span
              title={item.subCollection.title}
              className="inline-flex items-center gap-1 rounded-full bg-foreground/10 dark:bg-foreground/15 px-2.5 py-0.5 text-[11px] font-medium text-foreground max-w-[160px]"
            >
              <Hash className="size-3 shrink-0 opacity-75" />
              <span className="truncate">{item.subCollection.title}</span>
            </span>
          )}
          {item.tags?.slice(0, 2).map((tag) => (
            <span key={tag} className={TAG_PILL_CLASS}>
              {tag}
            </span>
          ))}
          {item.tags && item.tags.length > 2 && (
            <span className={TAG_PILL_CLASS}>+{item.tags.length - 2}</span>
          )}
        </div>

        {/* Date + external link + actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums pr-1">
            {formatDate(item.createdAt)}
          </span>

          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${item.title || domain}`}
            onClick={(e) => e.stopPropagation()}
            className="size-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-zinc-200/70 dark:hover:bg-muted opacity-90 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 transition-all [-webkit-touch-callout:none]"
          >
            <ArrowUpRight className="size-3.5" />
          </a>

          {collectionId && (
            <div className="opacity-90 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
              <DropdownMenu>
                <DropdownMenuTrigger
                  asChild
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    aria-label="Item actions"
                    className="size-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-zinc-200/70 dark:hover:bg-muted transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={6}
                  className={cn("min-w-[140px]", POPOVER_SURFACE)}
                >
                  <DropdownMenuItem
                    onClick={handleDelete}
                    className="cursor-pointer rounded-xl px-2.5 py-2 text-xs gap-2 text-destructive focus:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                    <span>Delete</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </div>

      {!onSelect && (
        <Suspense fallback={null}>
          <PreviewDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            item={item}
            collectionId={collectionId}
          />
        </Suspense>
      )}
    </>
  );
});
