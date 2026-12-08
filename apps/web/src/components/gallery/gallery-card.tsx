import { memo, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { ArrowUpRight, User } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { getDomainFromUrl } from "~/lib/utils";
import { AnimatedBookmarkIcon } from "./animated-bookmark-icon";
import { resolvePlayableVideoUrl, type GalleryItem } from "./types";

const RICH_MEDIA_URL_REGEX =
  /^https?:\/\/(?:www\.|mobile\.)?(?:(?:x|twitter)\.com\/[^/?#]+\/status\/\d+|recent\.design\/i\/[a-z0-9]+)/i;

// YouTube's hqdefault (480x360) and sddefault (640x480) are 4:3 with black
// letterbox bars baked into top & bottom of 16:9 videos.
const YOUTUBE_LETTERBOX_THUMB_REGEX =
  /^https?:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\/vi(?:_webp)?\/[^/]+\/(?:hq|sd)default\.(?:jpg|webp)/i;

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
  showTitleOverlay?: boolean;
  collectionLabel?: string;
}

export const GalleryCard = memo(function GalleryCard({
  item,
  owner,
  isBookmarked,
  isBookmarkPending,
  onToggleBookmark,
  onSelect,
  showTitleOverlay = false,
  collectionLabel,
}: GalleryCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [shouldLoadMedia, setShouldLoadMedia] = useState(false);
  const [isInView, setIsInView] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [bookmarkPopCount, setBookmarkPopCount] = useState(0);

  const hasRichMedia = RICH_MEDIA_URL_REGEX.test(item.url);

  // Defer oEmbed lookups until the card is near the viewport, and pause
  // off-screen videos so scrolling large collections doesn't melt the GPU.
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === "undefined") {
      setShouldLoadMedia(true);
      setIsInView(true);
      return;
    }

    const prefetchObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShouldLoadMedia(true);
          prefetchObserver.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    prefetchObserver.observe(el);

    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        setIsInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.1 },
    );
    visibilityObserver.observe(el);

    return () => {
      prefetchObserver.disconnect();
      visibilityObserver.disconnect();
    };
  }, []);

  const { data: richMedia } = trpc.ogp.getOembed.useQuery(
    { url: item.url },
    {
      enabled: hasRichMedia && shouldLoadMedia,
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
  const domain = getDomainFromUrl(item.url);
  const ownerInitial = owner?.name?.trim()?.[0]?.toUpperCase();

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;

    if (isInView && !prefersReducedMotion) {
      const playPromise = video.play();
      if (playPromise) {
        playPromise.catch(() => {
          // Autoplay can be blocked before interaction; keep poster visible.
        });
      }
    } else {
      video.pause();
    }
  }, [isInView, videoUrl, prefersReducedMotion]);

  return (
    <article
      ref={cardRef}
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
        "transition-[border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-foreground/25 hover:shadow-md",
        "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {/* Visual body: native video, image, or clean typographic fallback */}
      <div className="w-full">
        {videoUrl ? (
          <div className="relative w-full overflow-hidden bg-black">
            <video
              ref={videoRef}
              src={videoUrl}
              poster={posterUrl ?? undefined}
              preload="metadata"
              loop
              muted
              playsInline
              onError={() => setVideoFailed(true)}
              className="block w-full h-auto object-cover"
            />
            <div
              className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/8 dark:ring-white/10"
              aria-hidden="true"
            />
            <div
              className={cn(
                "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent",
                showTitleOverlay
                  ? "h-36 from-black/85 via-black/45"
                  : "h-20 from-black/35 via-black/10",
              )}
              aria-hidden="true"
            />
          </div>
        ) : hasImage ? (
          <div
            className={cn(
              "relative w-full overflow-hidden bg-muted/60",
              isYouTubeLetterbox && "aspect-video",
            )}
          >
            <img
              src={posterUrl!}
              alt={item.title || domain}
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
              className={cn(
                "block object-cover transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-[1.02] motion-reduce:transition-none",
                isYouTubeLetterbox ? "size-full" : "w-full h-auto",
              )}
            />
            {/* Subtle inner ring so light-background images stay distinct on light mode */}
            <div
              className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/8 dark:ring-white/10"
              aria-hidden="true"
            />
            {/* Scrim so corner pills and optional link heading stay crisp over any image */}
            <div
              className={cn(
                "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent",
                showTitleOverlay
                  ? "h-36 from-black/85 via-black/45"
                  : "h-20 from-black/35 via-black/10",
              )}
              aria-hidden="true"
            />
          </div>
        ) : (
          <div className="min-h-[196px] p-5 pb-16 flex flex-col justify-between bg-muted/75 dark:bg-muted/45 transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted">
            <div className="space-y-2">
              {(item.subCollection?.title || collectionLabel) && (
                <span className="inline-block text-[11px] font-medium text-muted-foreground">
                  {item.subCollection?.title ?? collectionLabel}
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
      </div>

      {/* Top-right: Bookmark button (appears on hover, stays visible when bookmarked) */}
      <button
        type="button"
        disabled={isBookmarkPending}
        aria-label={isBookmarked ? "Remove from Bookmark" : "Save to Bookmark"}
        aria-pressed={isBookmarked}
        onClick={(e) => {
          e.stopPropagation();
          if (!isBookmarked) {
            setBookmarkPopCount((c) => c + 1);
          }
          onToggleBookmark(item.id);
        }}
        className={cn(
          "absolute top-3 right-3 z-10 size-9 rounded-full flex items-center justify-center",
          "backdrop-blur-md ring-1 ring-inset cursor-pointer",
          "transition-[transform,opacity,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
          "active:scale-[0.95] motion-reduce:active:scale-100",
          isBookmarked
            ? "opacity-100 bg-neutral-800/70 hover:bg-neutral-800/85 text-white ring-white/20 shadow-xs"
            : "opacity-90 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 focus-visible:opacity-100 bg-neutral-800/45 hover:bg-neutral-800/65 text-white ring-white/15",
          isBookmarkPending && "opacity-60 pointer-events-none",
        )}
      >
        <AnimatedBookmarkIcon
          isBookmarked={isBookmarked}
          popTrigger={bookmarkPopCount}
          className="size-4"
        />
      </button>

      {/* Top-left: optional frosted collection badge when showing title overlay */}
      {showTitleOverlay && collectionLabel && (videoUrl || hasImage) && (
        <span className="pointer-events-none absolute top-3 left-3 z-10 max-w-[65%] truncate rounded-full bg-neutral-900/55 px-2.5 py-1 text-[11px] font-medium text-white/95 ring-1 ring-inset ring-white/15 backdrop-blur-md">
          {collectionLabel}
        </span>
      )}

      {/* Bottom-left: Link heading over dark gradient (home mode) or owner avatar (gallery mode) */}
      {showTitleOverlay && (videoUrl || hasImage) ? (
        <div className="pointer-events-none absolute inset-x-3.5 bottom-3 z-10 pr-10 space-y-0.5">
          <h3 className="text-[13.5px] font-medium leading-snug text-white line-clamp-2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
            {item.title || domain}
          </h3>
          <p className="text-[11px] text-white/75 truncate">{domain}</p>
        </div>
      ) : (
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
      )}

      {/* Bottom-right: Circular external link button */}
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${item.title || domain}`}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "absolute bottom-3 right-3 z-10 size-9 md:size-8 rounded-full flex items-center justify-center [-webkit-touch-callout:none]",
          "bg-neutral-800/45 hover:bg-neutral-800/65 text-white ring-1 ring-inset ring-white/15 backdrop-blur-md",
          "transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 active:scale-[0.95] motion-reduce:transition-none",
        )}
      >
        <ArrowUpRight className="size-4" />
      </a>
    </article>
  );
});
