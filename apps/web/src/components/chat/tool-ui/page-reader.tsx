import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import { ExternalLink } from "@repo/ui/icons";
import { dropTitle } from "~/lib/chat/page-format";
import { summarizePage } from "~/lib/chat/page-summary";
import { Favicon } from "./favicon";
import { domain } from "~/lib/chat/domain";
import { FormattedPage } from "./formatted-page";

/** A page as the webFetch tool returns it. */
export type FetchedPage = { url: string; rawContent: string };

/**
 * A fetched page opened for reading: the same favicon, title and site link
 * as its row, then the page formatted, with images.
 *
 * `children` replaces the formatted body (the /ui page uses it to compare
 * renderings).
 */
export function PageReaderDialog({
  page,
  onClose,
  children,
}: {
  page: FetchedPage | null;
  onClose: () => void;
  children?: (markdown: string, url: string) => ReactNode;
}) {
  const title = page ? summarizePage(page.rawContent).title : null;
  const markdown = page ? dropTitle(page.rawContent, title) : "";

  return (
    <Dialog open={!!page} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent className="flex max-h-[80vh] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader className="gap-1 pr-8 text-left">
          <DialogTitle className="flex items-center gap-2 text-base">
            {page && (
              <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>img]:size-4 [&>img]:rounded-sm [&>svg]:size-4">
                <Favicon url={page.url} />
              </span>
            )}
            <span className="min-w-0 truncate">
              {title ?? (page ? domain(page.url) : "")}
            </span>
          </DialogTitle>
          <DialogDescription asChild>
            {page ? (
              <a
                href={page.url}
                target="_blank"
                rel="noopener"
                className="inline-flex w-fit items-center gap-1 pl-6 text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline"
              >
                {domain(page.url)}
                <ExternalLink className="size-3" />
              </a>
            ) : (
              <span />
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border px-4 py-3">
          {page &&
            (children ? (
              children(markdown, page.url)
            ) : (
              <FormattedPage markdown={markdown} url={page.url} />
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
