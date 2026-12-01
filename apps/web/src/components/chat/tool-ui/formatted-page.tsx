import { ImageOff } from "lucide-react";
import { useState } from "react";
import { MessageResponse } from "@repo/ui/components/ai-elements/message";
import { cn } from "@repo/ui/lib/utils";
import {
  formatPage,
  type PageImage,
  type PageLink,
} from "~/lib/chat/page-format";

/** Markdown styling for page content: spacing, indented lists, quiet tables. */
export const MARKDOWN_CLASSES = cn(
  "text-sm leading-relaxed",
  "[&_h1]:mt-0 [&_h1]:mb-2 [&_h1]:text-base [&_h1]:font-semibold",
  "[&_h2]:mt-5 [&_h2]:mb-1.5 [&_h2]:text-sm [&_h2]:font-semibold",
  "[&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-medium",
  "[&_p]:my-2 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
  "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5",
  "[&_li]:my-1 [&_li]:pl-1 [&_li::marker]:text-muted-foreground",
  "[&_table]:my-3 [&_table]:text-xs",
);

/** Chips shown before a long row folds behind "+N more". */
const CHIPS_SHOWN = 8;

/** A row of the page's links as small chips; long rows start folded. */
function LinkChips({ links }: { links: PageLink[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? links : links.slice(0, CHIPS_SHOWN);
  const hidden = links.length - shown.length;
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((link, j) => (
        <a
          key={j}
          href={link.href}
          target="_blank"
          rel="noopener"
          className="max-w-56 truncate rounded-full border bg-muted/40 px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {link.text}
        </a>
      ))}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="rounded-full px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          +{hidden} more
        </button>
      )}
    </div>
  );
}

/**
 * An image from the page, in a fixed-size box so the text never jumps as it
 * loads: a pulsing skeleton while loading, a quiet placeholder if it fails.
 * Loads only near the viewport and after everything else.
 */
function PageImg({ image, thumb }: { image: PageImage; thumb?: boolean }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">(
    "loading",
  );
  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-md border bg-muted",
        thumb
          ? "h-20 w-32"
          : // A failed single image shrinks to one line so it can't push the
            // text down; a thumbnail keeps its slot in the strip.
            state === "failed"
            ? "w-fit"
            : "h-48 w-full max-w-md",
        state === "loading" && "animate-pulse",
      )}
    >
      {state === "failed" ? (
        <a
          href={image.src}
          target="_blank"
          rel="noopener"
          title={image.alt || image.src}
          className={cn(
            "flex gap-1 text-[11px] text-muted-foreground/70 hover:text-muted-foreground",
            thumb
              ? "size-full flex-col items-center justify-center p-2 text-center"
              : "items-center px-2 py-1",
          )}
        >
          <ImageOff className="size-4 shrink-0" />
          {/* A single image's alt is already its caption below. */}
          <span className="line-clamp-2">
            {(thumb && image.alt) || "Image unavailable"}
          </span>
        </a>
      ) : (
        <img
          src={image.src}
          alt={image.alt}
          title={image.alt || undefined}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          // Don't tell the site which Dex page loaded its image.
          referrerPolicy="no-referrer"
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
          className={cn(
            "size-full transition-opacity duration-300",
            thumb ? "object-cover" : "object-contain",
            state === "loaded" ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}

/**
 * A fetched page with every kind of line styled for what it is: prose as
 * markdown, nav rows as link chips, images shown, fragments as a muted
 * line, and boilerplate as fine print at the end.
 */
export function FormattedPage({
  markdown,
  url,
  showImages = true,
}: {
  markdown: string;
  url: string;
  showImages?: boolean;
}) {
  const { blocks, footer } = formatPage(markdown, url);

  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "markdown":
            return (
              <div key={i} className={MARKDOWN_CLASSES}>
                <MessageResponse>{block.text}</MessageResponse>
              </div>
            );
          case "links":
            return <LinkChips key={i} links={block.links} />;
          case "images":
            if (!showImages) return null;
            return block.images.length === 1 ? (
              <figure key={i} className="m-0 flex flex-col gap-1">
                <PageImg image={block.images[0]!} />
                {block.images[0]!.alt && (
                  <figcaption className="text-xs text-muted-foreground">
                    {block.images[0]!.alt}
                  </figcaption>
                )}
              </figure>
            ) : (
              <div key={i} className="flex gap-2 overflow-x-auto pb-1">
                {block.images.map((image, j) => (
                  <PageImg key={j} image={image} thumb />
                ))}
              </div>
            );
          case "note":
            return (
              <p
                key={i}
                className="m-0 text-xs tracking-wide text-muted-foreground/70 uppercase"
              >
                {block.text}
              </p>
            );
        }
      })}
      {footer.length > 0 && (
        <footer className="mt-2 border-t pt-2 text-[11px] leading-snug text-muted-foreground/70">
          {footer.join(" · ")}
        </footer>
      )}
    </div>
  );
}
