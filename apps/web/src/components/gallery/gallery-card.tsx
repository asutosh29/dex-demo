import { memo, useState } from "react";
import { ArrowUpRight, Bookmark, User } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { getDomainFromUrl } from "~/lib/utils";
import type { GalleryItem } from "./types";

interface GalleryCardProps {
  item: GalleryItem;
  owner?: {
    name?: string | null;
    image?: string | null;
  } | null;
  isBookmarked: boolean;
  isBookmarkPending: boolean;
  onToggleBookmark: (itemId: string) => void;
  onSelect: (item: GalleryItem) => void;
}

export const GalleryCard = memo(function GalleryCard({
  item,
  owner,
  isBookmarked,
  isBookmarkPending,
  onToggleBookmark,
  onSelect,
}: GalleryCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const hasImage = Boolean(item.image) && !imageFailed;
  const domain = getDomainFromUrl(item.url);
  const ownerInitial = owner?.name?.trim()?.[0]?.toUpperCase();

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={cn(
        "group relative mb-4 break-inside-avoid overflow-hidden rounded-2xl",
        "border border-border/90 bg-card text-card-foreground shadow-[0_1px_3px_rgba(0,0,0,0.05)]",
        "transition-all duration-200 hover:border-foreground/25 hover:shadow-md",
        "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {/* Visual body: image or clean typographic fallback */}
      {hasImage ? (
        <div className="relative w-full overflow-hidden bg-muted/60">
          <img
            src={item.image!}
            alt={item.title || domain}
            loading="lazy"
            onError={() => setImageFailed(true)}
            className="block w-full h-auto object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
          />
          {/* Subtle inner ring so light-background images stay distinct on light mode */}
          <div
            className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/8 dark:ring-white/10"
            aria-hidden="true"
          />
          {/* Subtle scrim so corner pills stay crisp over any image */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/35 via-black/10 to-transparent"
            aria-hidden="true"
          />
        </div>
      ) : (
        <div className="min-h-[196px] p-5 pb-16 flex flex-col justify-between bg-muted/75 dark:bg-muted/45 transition-colors group-hover:bg-muted">
          <div className="space-y-2">
            {item.subCollection && (
              <span className="inline-block text-[11px] font-medium text-muted-foreground">
                {item.subCollection.title}
              </span>
            )}
            <h3 className="text-[15px] font-medium leading-snug text-foreground line-clamp-3">
              {item.title || domain}
            </h3>
            {item.tldr && (
              <p className="text-xs leading-relaxed text-muted-foreground line-clamp-4">
                {item.tldr}
              </p>
            )}
          </div>
          <p className="mt-4 text-[11px] text-muted-foreground/75 truncate">
            {domain}
          </p>
        </div>
      )}

      {/* Top-right: Bookmark button (appears on hover, stays visible when bookmarked) */}
      <button
        type="button"
        disabled={isBookmarkPending}
        aria-label={isBookmarked ? "Remove from Bookmark" : "Save to Bookmark"}
        aria-pressed={isBookmarked}
        onClick={(e) => {
          e.stopPropagation();
          onToggleBookmark(item.id);
        }}
        className={cn(
          "absolute top-3 right-3 z-10 size-9 rounded-full flex items-center justify-center",
          "backdrop-blur-md border transition-all duration-150 cursor-pointer",
          isBookmarked
            ? "opacity-100 bg-foreground text-background border-foreground/80 shadow-sm"
            : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 bg-black/55 hover:bg-black/75 text-white border-white/20",
          isBookmarkPending && "opacity-60 pointer-events-none",
        )}
      >
        <Bookmark className={cn("size-4", isBookmarked && "fill-current")} />
      </button>

      {/* Bottom-left: Collection owner profile avatar */}
      <div
        className={cn(
          "absolute bottom-3 left-3 z-10 size-8 rounded-full flex items-center justify-center overflow-hidden",
          "bg-background/95 backdrop-blur-md border border-white/80 dark:border-border/80 shadow-sm",
        )}
        title={owner?.name ?? undefined}
      >
        {owner?.image && !avatarFailed ? (
          <img
            src={owner.image}
            alt={owner.name ?? "Collection owner"}
            onError={() => setAvatarFailed(true)}
            className="size-full object-cover"
          />
        ) : ownerInitial ? (
          <span className="text-xs font-semibold text-foreground">
            {ownerInitial}
          </span>
        ) : (
          <User className="size-4 text-muted-foreground" />
        )}
      </div>

      {/* Bottom-right: Circular external link button */}
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${item.title || domain}`}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "absolute bottom-3 right-3 z-10 size-8 rounded-full flex items-center justify-center",
          "bg-black/50 hover:bg-black/75 text-white border border-white/20 backdrop-blur-md",
          "transition-all duration-150 hover:scale-105",
        )}
      >
        <ArrowUpRight className="size-4" />
      </a>
    </article>
  );
});
