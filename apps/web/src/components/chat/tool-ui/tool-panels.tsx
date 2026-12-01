import { useState } from "react";
import { FileText } from "@repo/ui/icons";
import { domain } from "~/lib/chat/domain";
import { summarizePage } from "~/lib/chat/page-summary";
import { Favicon } from "./favicon";
import { PageReaderDialog, type FetchedPage } from "./page-reader";
import { ToolPanel, ToolRow, ToolRows } from "./tool-panel";
import type { ToolContext, ToolItem } from "./tools";

/** Items from a tool's output; a row opens the item when the chat can. */
export function ItemRows({
  items,
  ctx,
}: {
  items: ToolItem[];
  ctx: ToolContext;
}) {
  return (
    <ToolRows>
      {items.map((item) => (
        <ToolRow
          key={item.id}
          icon={<FileText />}
          title={item.title}
          meta={
            item.placements?.[0]
              ? `# ${item.placements[0].name}`
              : domain(item.url)
          }
          onClick={ctx.onOpenItem ? () => ctx.onOpenItem!(item) : undefined}
        />
      ))}
    </ToolRows>
  );
}

/**
 * One row per fetched page (title and a clean excerpt); clicking a row
 * opens the page in the reader. The full output is under Raw.
 */
export function WebFetchPanel({
  pages,
  raw,
}: {
  pages: FetchedPage[];
  raw: unknown;
}) {
  const [open, setOpen] = useState<FetchedPage | null>(null);
  return (
    <>
      <ToolPanel raw={raw}>
        <ToolRows>
          {pages.map((page) => {
            const { title, excerpt } = summarizePage(page.rawContent);
            return (
              <ToolRow
                key={page.url}
                icon={<Favicon url={page.url} />}
                title={title ?? domain(page.url)}
                description={excerpt ?? undefined}
                meta={title ? domain(page.url) : undefined}
                onClick={() => setOpen(page)}
              />
            );
          })}
        </ToolRows>
      </ToolPanel>
      <PageReaderDialog page={open} onClose={() => setOpen(null)} />
    </>
  );
}
