import { useEffect, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Globe,
  Loader2,
  User,
  X,
} from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { hasStackedModalAbove, isEditableTarget } from "~/lib/keyboard";
import { useMediaQuery } from "~/lib/hooks/use-media-query";
import { trpc } from "~/lib/trpc";
import { getDomainFromUrl } from "~/lib/utils";
import OEmbedViewer from "~/components/dashboard/collections/collection-card/oembed-viewer";
import { AnimatedBookmarkIcon } from "./animated-bookmark-icon";
import {
  isSafeHttpUrl,
  resolvePlayableVideoUrl,
  type GalleryItem,
} from "./types";

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const IFRAME_SANDBOX_FLAGS =
  "allow-scripts allow-same-origin allow-forms allow-popups";

interface GalleryItemDetailProps {
  item: GalleryItem;
  collectionTitle: string;
  owner?: {
    name?: string | null;
    image?: string | null;
  } | null;
  sidebarCollapsed?: boolean;
  isBookmarked: boolean;
  isBookmarkPending: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleBookmark: (itemId: string) => void;
}

export function GalleryItemDetail({
  item,
  collectionTitle,
  owner,
  sidebarCollapsed = false,
  isBookmarked,
  isBookmarkPending,
  hasPrev,
  hasNext,
  onClose,
  onPrev,
  onNext,
  onToggleBookmark,
}: GalleryItemDetailProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [failedImageId, setFailedImageId] = useState<string | null>(null);
  const [failedVideoId, setFailedVideoId] = useState<string | null>(null);
  const [failedFaviconId, setFailedFaviconId] = useState<string | null>(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [loadedIframeId, setLoadedIframeId] = useState<string | null>(null);
  const [preferMediaId, setPreferMediaId] = useState<string | null>(null);
  const [bookmarkPopCount, setBookmarkPopCount] = useState(0);

  const imageFailed = failedImageId === item.id;
  const videoFailed = failedVideoId === item.id;
  const faviconFailed = failedFaviconId === item.id;
  const iframeLoaded = loadedIframeId === item.id;
  const preferMedia = preferMediaId === item.id;
  const avatarFailed =
    Boolean(owner?.image) && failedAvatarUrl === owner?.image;
  const ownerInitial = owner?.name?.trim()?.[0]?.toUpperCase();

  const dialogRef = useRef<HTMLDivElement>(null);

  // Keyboard navigation: Escape, ArrowLeft, ArrowRight
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) {
        return;
      }
      // Don't close or navigate the lightbox while a modal (e.g. Cmd+K, Add Link, or confirmation dialog) is open on top.
      if (hasStackedModalAbove(dialogRef.current)) {
        return;
      }
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" && hasPrev) {
        onPrev();
      } else if (e.key === "ArrowRight" && hasNext) {
        onNext();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasNext, hasPrev, onClose, onNext, onPrev]);

  const { data: oembedData, isLoading: isLoadingEmbed } =
    trpc.ogp.getOembed.useQuery(
      { url: item.url },
      { staleTime: 5 * 60 * 1000 },
    );

  const { data: canIframe, isLoading: isLoadingCanIframe } =
    trpc.ogp.canIframe.useQuery(
      { url: item.url },
      { staleTime: 5 * 60 * 1000 },
    );

  const domain = getDomainFromUrl(item.url);
  const createdDate = new Date(item.createdAt);
  const relativeTime = Number.isNaN(createdDate.getTime())
    ? ""
    : formatDistanceToNow(createdDate, { addSuffix: true });
  const formattedDate = Number.isNaN(createdDate.getTime())
    ? ""
    : createdDate.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });

  const isDesktop = useMediaQuery("(min-width: 768px)");
  const videoUrl = !videoFailed
    ? resolvePlayableVideoUrl(oembedData?.video_url)
    : undefined;
  const posterUrl = oembedData?.thumbnail_url || item.image;
  const hasImage = Boolean(posterUrl) && !imageFailed;
  const hasFallbackMedia = Boolean(videoUrl) || hasImage;
  const currentOrigin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const canShowIframe =
    Boolean(canIframe) &&
    isSafeHttpUrl(item.url, currentOrigin) &&
    !oembedData?.html;
  const showIframe = canShowIframe && !preferMedia;

  return (
    <div
      ref={dialogRef}
      className={cn(
        "fixed inset-y-0 left-0 right-0 h-dvh z-40 flex transition-[left] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
        !sidebarCollapsed && "md:left-56",
      )}
      role="dialog"
      data-state="open"
      aria-modal="true"
      aria-label={item.title || domain}
    >
      {/* Full-overlay blurred backdrop spanning behind both left detail panel and right preview */}
      <motion.div
        initial={
          prefersReducedMotion
            ? { opacity: 0 }
            : { backdropFilter: "blur(0px)", WebkitBackdropFilter: "blur(0px)" }
        }
        animate={
          prefersReducedMotion
            ? { opacity: 1 }
            : {
                backdropFilter: "blur(24px)",
                WebkitBackdropFilter: "blur(24px)",
              }
        }
        exit={
          prefersReducedMotion
            ? { opacity: 0 }
            : { backdropFilter: "blur(0px)", WebkitBackdropFilter: "blur(0px)" }
        }
        transition={{
          duration: prefersReducedMotion ? 0.12 : 0.18,
          ease: EASE_OUT,
        }}
        onClick={onClose}
        aria-hidden="true"
        className="absolute inset-0 z-0 bg-background/60 cursor-pointer"
      />

      {/* Left canvas with full live site / media preview */}
      <div
        onClick={onClose}
        className={cn(
          "hidden md:flex flex-1 min-w-0 relative z-10 items-center justify-center overflow-auto cursor-pointer",
          showIframe ? "p-4 lg:p-6" : "p-8 lg:p-14",
        )}
      >
        <motion.div
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, transform: "scale(0.96)" }
          }
          animate={{
            opacity: 1,
            transform: "scale(1)",
            transition: {
              duration: prefersReducedMotion ? 0.14 : 0.22,
              ease: EASE_OUT,
            },
          }}
          exit={
            prefersReducedMotion
              ? { opacity: 0, transition: { duration: 0.12 } }
              : {
                  opacity: 0,
                  transform: "scale(0.97)",
                  transition: { duration: 0.16, ease: EASE_OUT },
                }
          }
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "relative z-10 cursor-default w-full flex items-center justify-center",
            showIframe ? "h-full" : "max-w-4xl",
          )}
        >
          {(isLoadingEmbed || isLoadingCanIframe) && !hasImage && !videoUrl ? (
            <div className="size-24 rounded-2xl bg-card border border-border/60 shadow-xl flex items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : oembedData?.html ? (
            <div className="rounded-2xl bg-card border border-border/60 shadow-2xl p-6 max-h-[88vh] w-full max-w-[580px] overflow-auto">
              <OEmbedViewer
                html={oembedData.html as string}
                className="max-h-full"
              />
            </div>
          ) : showIframe && isDesktop ? (
            <div className="relative w-full h-full rounded-2xl overflow-hidden shadow-2xl border border-border/60 bg-background">
              {!iframeLoaded && (
                <div className="absolute inset-0 flex items-center justify-center bg-card/90 pointer-events-none z-10">
                  {hasImage ? (
                    <img
                      src={posterUrl!}
                      alt={item.title || domain}
                      className="w-full h-full object-contain opacity-40"
                    />
                  ) : null}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Loader2 className="size-6 animate-spin text-muted-foreground" />
                  </div>
                </div>
              )}
              <iframe
                key={item.id}
                src={item.url}
                title={item.title || domain}
                sandbox={IFRAME_SANDBOX_FLAGS}
                referrerPolicy="no-referrer"
                onLoad={() => setLoadedIframeId(item.id)}
                className={cn(
                  "w-full h-full border-0 bg-white transition-opacity duration-200",
                  iframeLoaded ? "opacity-100" : "opacity-0",
                )}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 px-3 pb-3 flex items-end justify-between gap-2 bg-linear-to-t from-background/70 via-background/30 to-transparent">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/75 hover:bg-background/90 backdrop-blur-xl shadow-md px-3 py-1.5 text-xs font-medium text-foreground transition-colors"
                >
                  <ArrowUpRight className="size-3.5 text-muted-foreground shrink-0" />
                  <span className="truncate max-w-[240px]">{domain}</span>
                </a>
                {hasFallbackMedia && (
                  <button
                    type="button"
                    onClick={() => setPreferMediaId(item.id)}
                    className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/75 hover:bg-background/90 backdrop-blur-xl shadow-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    Show preview
                  </button>
                )}
              </div>
            </div>
          ) : videoUrl && isDesktop ? (
            <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-border/60 bg-black max-h-[88vh] flex items-center justify-center">
              <video
                src={videoUrl}
                poster={posterUrl ?? undefined}
                controls
                autoPlay
                loop
                muted
                playsInline
                onError={() => setFailedVideoId(item.id)}
                className="block max-h-[88vh] max-w-full w-auto h-auto object-contain"
              />
              {canShowIframe && (
                <button
                  type="button"
                  onClick={() => setPreferMediaId(null)}
                  className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 hover:bg-black/80 backdrop-blur-xl shadow-md px-3 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  <Globe className="size-3.5" />
                  <span>Live site</span>
                </button>
              )}
            </div>
          ) : hasImage ? (
            <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-border/60 bg-card max-h-[88vh]">
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group relative block"
              >
                <img
                  src={posterUrl!}
                  alt={item.title || domain}
                  onError={() => setFailedImageId(item.id)}
                  className="block max-h-[88vh] max-w-full w-auto h-auto object-contain"
                />
              </a>
              {canShowIframe && (
                <button
                  type="button"
                  onClick={() => setPreferMediaId(null)}
                  className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/80 hover:bg-background/95 backdrop-blur-xl shadow-md px-3 py-1.5 text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  <Globe className="size-3.5 text-muted-foreground" />
                  <span>Live site</span>
                </button>
              )}
            </div>
          ) : (
            <div className="w-full max-w-xl rounded-2xl border border-border/60 bg-card shadow-2xl p-10 space-y-5">
              <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                {item.favicon && !faviconFailed ? (
                  <img
                    src={item.favicon}
                    alt=""
                    onError={() => setFailedFaviconId(item.id)}
                    className="size-4 object-contain"
                  />
                ) : (
                  <Globe className="size-4" />
                )}
                <span>{domain}</span>
              </div>
              <h3 className="text-2xl font-semibold tracking-tight text-foreground leading-snug">
                {item.title || domain}
              </h3>
              {item.tldr && (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {item.tldr}
                </p>
              )}
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:underline pt-2"
              >
                <span>Open original link</span>
                <ArrowUpRight className="size-4" />
              </a>
            </div>
          )}
        </motion.div>
      </div>

      {/* Right detail column */}
      <motion.div
        initial={
          prefersReducedMotion
            ? { opacity: 0 }
            : { opacity: 0, transform: "translateX(16px)" }
        }
        animate={{
          opacity: 1,
          transform: "translateX(0px)",
          transition: {
            duration: prefersReducedMotion ? 0.14 : 0.24,
            ease: EASE_OUT,
          },
        }}
        exit={
          prefersReducedMotion
            ? { opacity: 0, transition: { duration: 0.12 } }
            : {
                opacity: 0,
                transform: "translateX(16px)",
                transition: { duration: 0.18, ease: EASE_OUT },
              }
        }
        className="relative z-10 w-full md:w-[360px] lg:w-[400px] shrink-0 bg-background border-l border-border/60 flex flex-col h-dvh overflow-y-auto overscroll-contain shadow-xl md:shadow-none"
      >
        {/* Top bar: Cross on left; Bookmark, Previous, Next on right */}
        <div className="flex items-center justify-between px-5 md:px-6 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-2 sticky top-0 bg-background/95 backdrop-blur-sm z-10">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail view"
            title="Close (Esc)"
            className="size-9 md:size-8 rounded-full bg-zinc-200/70 hover:bg-zinc-200 dark:bg-muted/75 dark:hover:bg-muted text-foreground/75 hover:text-foreground flex items-center justify-center transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95] motion-reduce:active:scale-100 cursor-pointer"
          >
            <X className="size-4" strokeWidth={1.75} />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBookmarkPending}
              onClick={() => {
                if (!isBookmarked) {
                  setBookmarkPopCount((c) => c + 1);
                }
                onToggleBookmark(item.id);
              }}
              aria-label={
                isBookmarked ? "Remove from Bookmark" : "Save to Bookmark"
              }
              title={isBookmarked ? "Remove from Bookmark" : "Save to Bookmark"}
              aria-pressed={isBookmarked}
              className={cn(
                "size-9 md:size-8 rounded-full flex items-center justify-center transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95] motion-reduce:active:scale-100 cursor-pointer",
                isBookmarked
                  ? "bg-foreground text-background"
                  : "bg-zinc-200/70 hover:bg-zinc-200 dark:bg-muted/75 dark:hover:bg-muted text-foreground/75 hover:text-foreground",
              )}
            >
              <AnimatedBookmarkIcon
                isBookmarked={isBookmarked}
                popTrigger={bookmarkPopCount}
                className="size-3.5"
                strokeWidth={1.75}
              />
            </button>

            <button
              type="button"
              onClick={onPrev}
              disabled={!hasPrev}
              aria-label="Previous item"
              title="Previous item (←)"
              className="size-9 md:size-8 rounded-full bg-zinc-200/70 hover:bg-zinc-200 dark:bg-muted/75 dark:hover:bg-muted disabled:opacity-35 disabled:pointer-events-none text-foreground/75 hover:text-foreground flex items-center justify-center transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95] motion-reduce:active:scale-100 cursor-pointer"
            >
              <ArrowLeft className="size-3.5" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext}
              aria-label="Next item"
              title="Next item (→)"
              className="size-9 md:size-8 rounded-full bg-zinc-200/70 hover:bg-zinc-200 dark:bg-muted/75 dark:hover:bg-muted disabled:opacity-35 disabled:pointer-events-none text-foreground/75 hover:text-foreground flex items-center justify-center transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95] motion-reduce:active:scale-100 cursor-pointer"
            >
              <ArrowRight className="size-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Centered hero block */}
        <div className="px-7 pt-2 pb-4 text-center flex flex-col items-center">
          <div className="size-12 rounded-full ring-1 ring-black/8 dark:ring-white/10 bg-muted/50 flex items-center justify-center overflow-hidden">
            {owner?.image && !avatarFailed ? (
              <img
                src={owner.image}
                alt={owner.name ?? "Collection owner"}
                onError={() => setFailedAvatarUrl(owner.image ?? null)}
                className="size-full object-cover"
              />
            ) : ownerInitial ? (
              <span className="text-sm font-semibold text-foreground">
                {ownerInitial}
              </span>
            ) : (
              <User className="size-5 text-muted-foreground" />
            )}
          </div>

          <p className="mt-2.5 text-[13px] text-muted-foreground">
            {collectionTitle}
          </p>

          <h2 className="mt-0.5 text-[17px] font-semibold tracking-tight text-foreground leading-snug">
            {item.title || domain}
          </h2>

          {item.tldr && (
            <p className="mt-2.5 text-[13.5px] leading-relaxed text-foreground/85 max-w-[36ch]">
              {item.tldr}
            </p>
          )}

          {relativeTime && (
            <p className="mt-2.5 text-xs text-muted-foreground">
              {relativeTime}
            </p>
          )}
        </div>

        {/* Mobile preview (mounted only on small screens where left canvas is hidden) */}
        {!isDesktop &&
          (showIframe ? (
            <div className="md:hidden px-5 pb-6">
              <div className="relative w-full h-[52dvh] rounded-xl overflow-hidden border border-border/60 bg-background">
                {!iframeLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center bg-muted/40 pointer-events-none">
                    <Loader2 className="size-5 animate-spin text-muted-foreground" />
                  </div>
                )}
                <iframe
                  key={item.id}
                  src={item.url}
                  title={item.title || domain}
                  sandbox={IFRAME_SANDBOX_FLAGS}
                  referrerPolicy="no-referrer"
                  onLoad={() => setLoadedIframeId(item.id)}
                  className={cn(
                    "w-full h-full border-0 bg-white transition-opacity duration-200",
                    iframeLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
                {hasFallbackMedia && (
                  <button
                    type="button"
                    onClick={() => setPreferMediaId(item.id)}
                    className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/80 hover:bg-background/95 backdrop-blur-xl shadow-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    Show preview
                  </button>
                )}
              </div>
            </div>
          ) : videoUrl ? (
            <div className="md:hidden px-7 pb-6">
              <div className="relative">
                <video
                  src={videoUrl}
                  poster={posterUrl ?? undefined}
                  controls
                  autoPlay
                  loop
                  muted
                  playsInline
                  onError={() => setFailedVideoId(item.id)}
                  className="w-full rounded-xl border border-border/60 bg-black"
                />
                {canShowIframe && (
                  <button
                    type="button"
                    onClick={() => setPreferMediaId(null)}
                    className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 hover:bg-black/80 backdrop-blur-xl shadow-md px-2.5 py-1 text-xs font-medium text-white transition-colors cursor-pointer"
                  >
                    <Globe className="size-3.5" />
                    <span>Live site</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            hasImage && (
              <div className="md:hidden px-7 pb-6">
                <div className="relative">
                  <img
                    src={posterUrl!}
                    alt={item.title || domain}
                    onError={() => setFailedImageId(item.id)}
                    className="w-full rounded-xl border border-border/60 object-cover"
                  />
                  {canShowIframe && (
                    <button
                      type="button"
                      onClick={() => setPreferMediaId(null)}
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/80 hover:bg-background/95 backdrop-blur-xl shadow-md px-2.5 py-1 text-xs font-medium text-foreground transition-colors cursor-pointer"
                    >
                      <Globe className="size-3.5 text-muted-foreground" />
                      <span>Live site</span>
                    </button>
                  )}
                </div>
              </div>
            )
          ))}

        {/* Metadata key-value rows */}
        <div className="px-7 mt-1 divide-y divide-border/50 text-[13px]">
          {owner?.name && (
            <MetadataRow label="Creator">
              <span className="text-foreground truncate max-w-[210px]">
                {owner.name}
              </span>
            </MetadataRow>
          )}

          <MetadataRow label="Source">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-foreground hover:underline max-w-[210px] truncate"
            >
              <span className="truncate">{domain}</span>
              <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
            </a>
          </MetadataRow>

          {item.subCollection && (
            <MetadataRow label="Category">
              <span className="text-foreground">
                {item.subCollection.title}
              </span>
            </MetadataRow>
          )}

          {item.tags && item.tags.length > 0 && (
            <MetadataRow label="Tags">
              <div className="flex flex-wrap justify-end gap-1 max-w-[240px]">
                {item.tags.map((tag: string) => (
                  <span
                    key={tag}
                    className="rounded-full bg-zinc-200/70 dark:bg-muted/75 px-2 py-0.5 text-[11.5px] text-foreground/90 leading-snug"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </MetadataRow>
          )}

          {formattedDate && (
            <MetadataRow label="Saved">
              <span className="text-foreground">{formattedDate}</span>
            </MetadataRow>
          )}
        </div>

        {/* Subtle bottom external link */}
        <div className="mt-auto px-7 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-zinc-200/70 hover:bg-zinc-200 dark:bg-muted/75 dark:hover:bg-muted text-foreground active:scale-[0.98] transition-[transform,background-color] duration-150 py-2.5 md:py-2 px-4 text-xs font-medium"
          >
            <span>Open {domain}</span>
            <ArrowUpRight className="size-3.5 text-muted-foreground" />
          </a>
        </div>
      </motion.div>
    </div>
  );
}

function MetadataRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <div className="flex justify-end min-w-0">{children}</div>
    </div>
  );
}
