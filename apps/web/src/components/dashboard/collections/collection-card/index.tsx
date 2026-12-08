import { lazy, Suspense, memo, useState } from "react";
import {
  ArrowUpRight,
  Globe,
  Hash,
  MoreHorizontal,
  Trash2,
} from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/components/ui/dropdown-menu";
import { trpc } from "~/lib/trpc";
import { getDomainFromUrl } from "~/lib/utils";
import { POPOVER_SURFACE } from "~/lib/ui-tokens";
import { resolvePlayableVideoUrl } from "~/components/gallery/types";
import { useCollectionItem } from "../use-collection-item";
import type { CollectionItem, AnyCollectionItem } from "../use-collection-item";

const PreviewDialog = lazy(() => import("./preview-dialog"));

const RICH_MEDIA_URL_REGEX =
  /^https?:\/\/(?:www\.|mobile\.)?(?:(?:x|twitter)\.com\/[^/?#]+\/status\/\d+|recent\.design\/i\/[a-z0-9]+)/i;

// YouTube's hqdefault (480x360) and sddefault (640x480) are 4:3 with 12.5% black
// letterbox bars baked into top & bottom of 16:9 videos.
const YOUTUBE_LETTERBOX_THUMB_REGEX =
  /^https?:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\/vi(?:_webp)?\/[^/]+\/(?:hq|sd)default\.(?:jpg|webp)/i;

export type { CollectionItem };

interface CollectionCardProps {
  item: AnyCollectionItem;
  collectionId?: string;
  onSelect?: () => void;
  className?: string;
}

export const CollectionCard = memo(function CollectionCard({
  item,
  collectionId,
  onSelect,
  className,
}: CollectionCardProps) {
  const {
    draggable: { attributes, listeners, setNodeRef, isDragging },
    dialog: { open: dialogOpen, onOpenChange: setDialogOpen, handleOpen },
    actions: { handleDelete },
  } = useCollectionItem({ item, collectionId });

  const [imageFailed, setImageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const hasRichMedia = RICH_MEDIA_URL_REGEX.test(item.url);
  const { data: richMedia } = trpc.ogp.getOembed.useQuery(
    { url: item.url },
    {
      enabled: hasRichMedia,
      staleTime: 15 * 60 * 1000,
    },
  );

  const videoUrl = !videoFailed
    ? resolvePlayableVideoUrl(richMedia?.video_url)
    : undefined;
  const posterUrl = richMedia?.thumbnail_url || item.image;
  const hasImage = Boolean(posterUrl) && !imageFailed;
  const isYouTubeLetterbox = Boolean(
    posterUrl && YOUTUBE_LETTERBOX_THUMB_REGEX.test(posterUrl),
  );
  const hasVisual = Boolean(videoUrl || hasImage);
  const domain = getDomainFromUrl(item.url);

  const handleCardClick = () => {
    if (isDragging) return;
    if (onSelect) {
      onSelect();
    } else {
      handleOpen();
    }
  };

  return (
    <>
      <article
        ref={collectionId ? setNodeRef : undefined}
        {...(collectionId ? attributes : {})}
        {...(collectionId ? listeners : {})}
        onClick={handleCardClick}
        className={cn(
          "group relative w-full aspect-[4/3] overflow-hidden rounded-2xl",
          "border border-border/90 bg-card text-card-foreground shadow-[0_1px_3px_rgba(0,0,0,0.05)]",
          "transition-[border-color,box-shadow,transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-foreground/25 hover:shadow-md",
          collectionId
            ? "cursor-grab active:cursor-grabbing"
            : "cursor-pointer",
          collectionId && isDragging && "opacity-50 scale-[0.97]",
          className,
        )}
      >
        {/* Visual body: full-bleed video, full-bleed image, or typographic fallback */}
        {videoUrl ? (
          <div className="relative size-full overflow-hidden bg-black">
            <video
              src={videoUrl}
              poster={posterUrl ?? undefined}
              autoPlay
              loop
              muted
              playsInline
              onError={() => setVideoFailed(true)}
              className="block size-full object-cover"
            />
            <div
              className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/8 dark:ring-white/10"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/45 to-transparent"
              aria-hidden="true"
            />
          </div>
        ) : hasImage ? (
          <div className="relative size-full overflow-hidden bg-muted/60">
            <img
              src={posterUrl!}
              alt={item.title || domain}
              loading="lazy"
              onError={() => setImageFailed(true)}
              className={cn(
                "block size-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                isYouTubeLetterbox
                  ? "scale-[1.35] [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-[1.38]"
                  : "[@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-[1.03]",
              )}
            />
            <div
              className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/8 dark:ring-white/10"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/45 to-transparent"
              aria-hidden="true"
            />
          </div>
        ) : (
          <div className="size-full p-5 pb-14 flex flex-col justify-between bg-muted/75 dark:bg-muted/45 transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted">
            <div className="space-y-2 pt-6">
              <div className="flex items-center gap-2">
                {item.favicon ? (
                  <img
                    src={item.favicon}
                    alt=""
                    className="size-4 rounded-xs object-contain shrink-0"
                  />
                ) : (
                  <Globe className="size-4 text-muted-foreground shrink-0" />
                )}
                <span className="text-[11px] font-medium text-muted-foreground truncate">
                  {domain}
                </span>
              </div>
              <h3 className="text-[15px] font-medium leading-snug text-foreground line-clamp-2">
                {item.title || domain}
              </h3>
              {item.tldr && (
                <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2">
                  {item.tldr}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Top-left: Sub-collection badge */}
        {item.subCollection && (
          <div
            title={item.subCollection.title}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "absolute top-3 left-3 z-10 flex max-w-[calc(100%-4rem)] min-w-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur-md",
              hasVisual
                ? "bg-neutral-900/55 text-white/95 ring-1 ring-inset ring-white/15"
                : "bg-background/80 text-foreground/90 ring-1 ring-inset ring-black/8 dark:ring-white/10",
            )}
          >
            <Hash className="size-3 shrink-0 opacity-80" />
            <span className="truncate">{item.subCollection.title}</span>
          </div>
        )}

        {/* Top-right: Frosted overflow menu */}
        {collectionId && (
          <div className="absolute top-3 right-3 z-10 opacity-90 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
            <DropdownMenu>
              <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  aria-label="Item actions"
                  className={cn(
                    "size-8 rounded-full flex items-center justify-center backdrop-blur-md ring-1 ring-inset cursor-pointer active:scale-[0.95] transition-[transform,background-color] duration-150",
                    hasVisual
                      ? "bg-neutral-800/50 hover:bg-neutral-800/75 text-white ring-white/15"
                      : "bg-background/80 hover:bg-background text-foreground ring-black/8 dark:ring-white/10",
                  )}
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

        {/* Bottom-left: Title + domain over gradient scrim (for visual cards) */}
        {hasVisual && (
          <div className="pointer-events-none absolute inset-x-3.5 bottom-3 z-10 pr-10 space-y-0.5">
            <h3 className="text-[13.5px] font-medium leading-snug text-white line-clamp-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
              {item.title || domain}
            </h3>
            <div className="flex items-center gap-1.5 min-w-0">
              {item.favicon && (
                <img
                  src={item.favicon}
                  alt=""
                  className="size-3.5 rounded-xs object-contain shrink-0 opacity-90"
                />
              )}
              <p className="text-[11px] text-white/75 truncate">{domain}</p>
            </div>
          </div>
        )}

        {/* Bottom-right: Circular frosted external link button */}
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${item.title || domain}`}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "absolute bottom-3 right-3 z-10 size-8 rounded-full flex items-center justify-center [-webkit-touch-callout:none]",
            "backdrop-blur-md ring-1 ring-inset transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            "[@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 active:scale-[0.95] motion-reduce:transition-none",
            hasVisual
              ? "bg-neutral-800/45 hover:bg-neutral-800/70 text-white ring-white/15"
              : "bg-background/80 hover:bg-background text-foreground ring-black/8 dark:ring-white/10",
          )}
        >
          <ArrowUpRight className="size-4" />
        </a>
      </article>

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
