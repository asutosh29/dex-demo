import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Globe,
  Loader2,
  User,
  X,
} from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { trpc } from "~/lib/trpc";
import { getDomainFromUrl } from "~/lib/utils";
import OEmbedViewer from "~/components/dashboard/collections/collection-card/oembed-viewer";
import type { GalleryItem } from "./types";

interface GalleryItemDetailProps {
  item: GalleryItem;
  collectionTitle: string;
  owner?: {
    name?: string | null;
    image?: string | null;
  } | null;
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
  isBookmarked,
  isBookmarkPending,
  hasPrev,
  hasNext,
  onClose,
  onPrev,
  onNext,
  onToggleBookmark,
}: GalleryItemDetailProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const ownerInitial = owner?.name?.trim()?.[0]?.toUpperCase();

  // Keyboard navigation: Escape, ArrowLeft, ArrowRight
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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

  const hasImage = Boolean(item.image) && !imageFailed;

  return (
    <div
      className="fixed inset-y-0 left-0 md:left-56 right-0 z-40 flex animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={item.title || domain}
    >
      {/* Left detail column */}
      <div className="w-full md:w-[350px] lg:w-[390px] shrink-0 bg-background border-r border-border/70 flex flex-col h-full overflow-y-auto shadow-xl md:shadow-none">
        {/* Top bar: Close on left; Bookmark, Prev, Next on right */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 sticky top-0 bg-background/95 backdrop-blur-sm z-10">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail view"
            className="size-8 rounded-full bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBookmarkPending}
              onClick={() => onToggleBookmark(item.id)}
              aria-label={
                isBookmarked ? "Remove from Bookmark" : "Save to Bookmark"
              }
              aria-pressed={isBookmarked}
              className={cn(
                "size-8 rounded-full flex items-center justify-center transition-colors cursor-pointer",
                isBookmarked
                  ? "bg-foreground text-background"
                  : "bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              <Bookmark
                className={cn("size-3.5", isBookmarked && "fill-current")}
              />
            </button>

            <button
              type="button"
              onClick={onPrev}
              disabled={!hasPrev}
              aria-label="Previous item"
              className="size-8 rounded-full bg-muted/70 hover:bg-muted disabled:opacity-35 disabled:pointer-events-none text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext}
              aria-label="Next item"
              className="size-8 rounded-full bg-muted/70 hover:bg-muted disabled:opacity-35 disabled:pointer-events-none text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Centered hero block */}
        <div className="px-7 pt-4 pb-7 text-center flex flex-col items-center">
          <div className="size-12 rounded-full border border-border/70 bg-muted/40 flex items-center justify-center overflow-hidden mb-3.5">
            {owner?.image && !avatarFailed ? (
              <img
                src={owner.image}
                alt={owner.name ?? "Collection owner"}
                onError={() => setAvatarFailed(true)}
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

          <p className="text-xs text-muted-foreground">
            {item.subCollection?.title ?? collectionTitle}
          </p>

          <h2 className="mt-1 text-base font-semibold text-foreground leading-snug">
            {item.title || domain}
          </h2>

          {item.tldr && (
            <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
              {item.tldr}
            </p>
          )}

          {relativeTime && (
            <p className="mt-4 text-xs text-muted-foreground/75">
              {relativeTime}
            </p>
          )}
        </div>

        {/* Mobile preview (shown only on small screens where right canvas is hidden) */}
        {hasImage && (
          <div className="md:hidden px-6 pb-6">
            <img
              src={item.image!}
              alt={item.title || domain}
              onError={() => setImageFailed(true)}
              className="w-full rounded-xl border border-border/60 object-cover"
            />
          </div>
        )}

        {/* Metadata key-value rows */}
        <div className="px-7 border-t border-border/60 divide-y divide-border/60 text-[13px]">
          {owner?.name && (
            <MetadataRow label="Curator">
              <span className="text-foreground font-medium truncate max-w-[200px]">
                {owner.name}
              </span>
            </MetadataRow>
          )}

          <MetadataRow label="Source">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-foreground hover:underline font-medium max-w-[200px] truncate"
            >
              <span className="truncate">{domain}</span>
              <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
            </a>
          </MetadataRow>

          <MetadataRow label="Collection">
            <span className="text-foreground font-medium truncate max-w-[200px]">
              {collectionTitle}
            </span>
          </MetadataRow>

          {item.subCollection && (
            <MetadataRow label="Category">
              <span className="text-foreground font-medium">
                {item.subCollection.title}
              </span>
            </MetadataRow>
          )}

          {item.tags && item.tags.length > 0 && (
            <MetadataRow label="Tags">
              <div className="flex flex-col items-end gap-0.5 text-right">
                {item.tags.map((tag: string) => (
                  <span key={tag} className="text-foreground font-medium">
                    {tag}
                  </span>
                ))}
              </div>
            </MetadataRow>
          )}

          {formattedDate && (
            <MetadataRow label="Saved">
              <span className="text-foreground font-medium">
                {formattedDate}
              </span>
            </MetadataRow>
          )}
        </div>

        {/* Bottom visit link action */}
        <div className="mt-auto p-6">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-foreground text-background hover:opacity-90 transition-opacity py-2.5 px-4 text-xs font-medium"
          >
            <span>Visit {domain}</span>
            <ArrowUpRight className="size-3.5" />
          </a>
        </div>
      </div>

      {/* Right blurred canvas with elevated preview */}
      <div
        onClick={onClose}
        className="hidden md:flex flex-1 items-center justify-center p-10 lg:p-16 bg-background/70 backdrop-blur-xl overflow-auto cursor-pointer"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="cursor-default max-w-4xl w-full flex items-center justify-center"
        >
          {isLoadingEmbed && !hasImage ? (
            <div className="size-24 rounded-2xl bg-card border border-border/60 shadow-xl flex items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : oembedData?.html ? (
            <div className="rounded-2xl bg-card border border-border/60 shadow-2xl p-6 max-h-[84vh] overflow-auto">
              <OEmbedViewer
                html={oembedData.html as string}
                className="max-h-full"
              />
            </div>
          ) : hasImage ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative block rounded-2xl overflow-hidden shadow-2xl border border-border/60 bg-card max-h-[84vh]"
            >
              <img
                src={item.image!}
                alt={item.title || domain}
                onError={() => setImageFailed(true)}
                className="block max-h-[84vh] max-w-full w-auto h-auto object-contain"
              />
            </a>
          ) : (
            <div className="w-full max-w-xl rounded-2xl border border-border/60 bg-card shadow-2xl p-10 space-y-5">
              <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                {item.favicon && !faviconFailed ? (
                  <img
                    src={item.favicon}
                    alt=""
                    onError={() => setFaviconFailed(true)}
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
        </div>
      </div>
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
    <div className="flex items-start justify-between gap-4 py-3">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <div className="flex justify-end min-w-0">{children}</div>
    </div>
  );
}
