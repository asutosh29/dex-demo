import { createContext, useContext, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MessageResponse } from "@repo/ui/components/ai-elements/message";
import { ChevronRight, Globe } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { Button } from "@repo/ui/components/ui/button";
import { trpc } from "~/lib/trpc";
import { ToolLine } from "~/components/chat/tool-ui/tool-line";
import {
  PanelQuery,
  ToolPanel,
  ToolRow,
  ToolRows,
} from "~/components/chat/tool-ui/tool-panel";
import { cleanPageMarkdown, summarizePage } from "~/lib/chat/page-summary";
import { Favicon } from "~/components/chat/tool-ui/favicon";
import {
  FormattedPage,
  MARKDOWN_CLASSES,
} from "~/components/chat/tool-ui/formatted-page";
import { PageReaderDialog } from "~/components/chat/tool-ui/page-reader";

/* ------------------------------------------------------------------ */
/* Mock pages: markdown the way the search / fetch APIs return it.     */
/* ------------------------------------------------------------------ */

type Page = { url: string; markdown: string };

const PAGES: Page[] = [
  {
    url: "https://marsprogress.com/",
    markdown: `[Skip to content](#main)

LIVE[Time on Mars **04:59**](/mars-time/)[Perseverance's day **2,008**](/missions/perseverance/)[Curiosity's day **5,043**](/missions/curiosity/)[Earth–Mars **235.4M km**](/distance-to-mars/)

[MARS/PROGRESS](/)

[News](/news/) [Missions](/missions/) [Data](/data/) [About](/about/)

# Every step toward Mars, tracked live.

The latest on **Starship**, NASA's rovers and every mission heading for the Red Planet — with live countdowns, real-time Mars data and a source behind every fact.

![Mars rover on the surface](/img/hero.jpg)

## This week

- **Starship flight 12** reached orbit and relit its engines, a key step for a 2026 cargo attempt. [Read more](/news/starship-12/)
- **Perseverance** cached its 30th sample in the Jezero crater delta.
- **ESA's Rosalind Franklin** rover passed its final thermal-vacuum test.
- [Subscribe to the newsletter](/subscribe/)

## Missions on Mars right now

| Mission | Type | Since |
|---|---|---|
| Perseverance | Rover | 2021 |
| Curiosity | Rover | 2012 |
| MAVEN | Orbiter | 2014 |

© 2026 Mars Progress. All rights reserved. [Privacy policy](/privacy/)`,
  },
  {
    url: "https://www.anthropic.com/engineering/building-effective-agents",
    markdown: `[Anthropic](/) [Research](/research) [Engineering](/engineering) [Company](/company)

# Building effective agents

Over the past year, we've worked with dozens of teams building large language model (LLM) agents across industries. Consistently, the most successful implementations weren't using complex frameworks or specialized libraries. Instead, they were building with **simple, composable patterns**.

## What are agents?

Some customers define agents as fully autonomous systems that operate independently over extended periods, using various tools to accomplish complex tasks. Others use the term to describe more prescriptive implementations that follow predefined workflows.

- **Workflows** are systems where LLMs and tools are orchestrated through predefined code paths.
- **Agents** are systems where LLMs dynamically direct their own processes and tool usage.

> The views expressed in this post are those of the authors.`,
  },
];

/** Web search hits carry a markdown snippet in \`content\`. */
const SEARCH_HITS = [
  {
    title: "Every step toward Mars, tracked live.",
    url: PAGES[0]!.url,
    content:
      "The latest on **Starship**, NASA's rovers and every mission heading for the Red Planet. [Perseverance's day **2,008**](/missions/perseverance/) · [Earth–Mars **235.4M km**](/distance-to-mars/)\n\n- **Starship flight 12** reached orbit and relit its engines.\n- **Perseverance** cached its 30th sample.",
    publishedDate: "Dec 1",
  },
  {
    title: "Building effective agents",
    url: PAGES[1]!.url,
    content:
      "The most successful implementations weren't using complex frameworks. Instead, they were building with **simple, composable patterns**.\n\n- **Workflows**: predefined code paths\n- **Agents**: LLMs direct their own tool use",
    publishedDate: "Dec 19",
  },
];

const domain = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/* ------------------------------------------------------------------ */

/** Page content in a box that scrolls past `maxHeight`. */
function PageBody({
  children,
  maxHeight = 320,
}: {
  children: ReactNode;
  maxHeight?: number;
}) {
  return (
    <div style={{ maxHeight }} className="overflow-y-auto px-4 py-3">
      {children}
    </div>
  );
}

type Mode = "formatted" | "cleaned" | "raw";
const MODES: [Mode, string][] = [
  ["formatted", "Formatted"],
  ["cleaned", "Cleaned"],
  ["raw", "As returned"],
];

/** Formatted / Cleaned / As returned switch shared by every option. */
function useModeToggle() {
  const [mode, setMode] = useState<Mode>("formatted");
  const toggle = (
    <div className="flex shrink-0 items-center gap-1 rounded-md border p-0.5 text-xs whitespace-nowrap">
      {MODES.map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => setMode(value)}
          className={cn(
            "rounded px-2 py-0.5 transition-colors",
            mode === value
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
  const render = (markdown: string, url: string) =>
    mode === "formatted" ? (
      <FormattedPage markdown={markdown} url={url} />
    ) : (
      <div className={cn(MARKDOWN_CLASSES, "[&_img]:hidden")}>
        <MessageResponse>
          {mode === "cleaned" ? cleanPageMarkdown(markdown) : markdown}
        </MessageResponse>
      </div>
    );
  return { toggle, render };
}

/* Option A: each row expands in place into its rendered markdown. ---- */

function ExpandRow({
  title,
  meta,
  description,
  body,
}: {
  title: string;
  meta: string;
  description?: string;
  body: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted"
      >
        <ChevronRight
          className={cn(
            "mt-1 size-3 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-90",
          )}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-foreground">{title}</span>
          {!open && description && (
            <span className="line-clamp-2 text-xs text-muted-foreground">
              {description}
            </span>
          )}
        </span>
        <span className="mt-0.5 shrink-0 text-xs text-muted-foreground">
          {meta}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="mx-2 mb-2 rounded-md border bg-background">
              <PageBody maxHeight={260}>{body}</PageBody>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function OptionExpand() {
  const { toggle, render } = useModeToggle();
  const pages = useContext(PagesContext);
  return (
    <Option
      label="A. Expand in place"
      note="Each result opens underneath into its rendered content. Good for skimming one page; long pages scroll inside."
      toggle={toggle}
    >
      <ToolLine
        state="done"
        icon={<Globe />}
        title="Found 2 results"
        subtitle="“mars missions 2026”"
        defaultOpen
      >
        <ToolPanel
          header={
            <PanelQuery
              label="Searched the web for"
              query="mars missions 2026"
            />
          }
        >
          <div className="flex flex-col gap-0.5 p-1">
            {SEARCH_HITS.map((hit) => (
              <ExpandRow
                key={hit.url}
                title={hit.title}
                meta={hit.publishedDate}
                description={summarizePage(hit.content).excerpt ?? undefined}
                body={render(hit.content, hit.url)}
              />
            ))}
          </div>
        </ToolPanel>
      </ToolLine>
      <ToolLine state="done" icon={<Globe />} title="Read 2 pages" defaultOpen>
        <ToolPanel>
          <div className="flex flex-col gap-0.5 p-1">
            {pages.map((page) => {
              const s = summarizePage(page.markdown);
              return (
                <ExpandRow
                  key={page.url}
                  title={s.title ?? domain(page.url)}
                  meta={domain(page.url)}
                  description={s.excerpt ?? undefined}
                  body={render(page.markdown, page.url)}
                />
              );
            })}
          </div>
        </ToolPanel>
      </ToolLine>
    </Option>
  );
}

/* Option B: tabs in the panel header: Summary / Content / Raw. -------- */

function OptionTabs() {
  const { toggle, render } = useModeToggle();
  const pages = useContext(PagesContext);
  const [tab, setTab] = useState<"summary" | "content">("summary");
  const tabs = (
    <div className="flex items-center gap-0.5">
      {(["summary", "content"] as const).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => setTab(t)}
          className={cn(
            "rounded px-1.5 capitalize transition-colors",
            tab === t
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
  return (
    <Option
      label="B. Tabs in the panel"
      note="Summary is today's rows; Content renders every page one after another, with a small header per page. Raw stays as is."
      toggle={toggle}
    >
      <ToolLine state="done" icon={<Globe />} title="Read 2 pages" defaultOpen>
        <ToolPanel header={tabs} raw={pages}>
          {tab === "summary" ? (
            <ToolRows>
              {pages.map((page) => {
                const s = summarizePage(page.markdown);
                return (
                  <ToolRow
                    key={page.url}
                    icon={<Globe />}
                    title={s.title ?? domain(page.url)}
                    description={s.excerpt ?? undefined}
                    meta={domain(page.url)}
                  />
                );
              })}
            </ToolRows>
          ) : (
            <div className="divide-y">
              {pages.map((page) => (
                <PageSection
                  key={page.url}
                  page={page}
                  body={render(page.markdown, page.url)}
                />
              ))}
            </div>
          )}
        </ToolPanel>
      </ToolLine>
    </Option>
  );
}

/**
 * One page in the Content tab: a header with the site and title that opens
 * and closes it. Starts closed, like every tool detail. The header sticks
 * while its page is open, so you know which page you're reading.
 */
function PageSection({ page, body }: { page: Page; body: ReactNode }) {
  const [open, setOpen] = useState(false);
  const title = summarizePage(page.markdown).title;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2 bg-muted/80 px-3 py-1.5 text-left text-xs backdrop-blur transition-colors hover:bg-muted",
          open && "sticky top-0 z-10 border-b",
        )}
      >
        <ChevronRight
          className={cn(
            "size-3 shrink-0 text-muted-foreground transition-transform duration-150",
            open && "rotate-90",
          )}
        />
        <Globe className="size-3 shrink-0 text-muted-foreground" />
        <span className="shrink-0 text-muted-foreground">
          {domain(page.url)}
        </span>
        {title && (
          <span className="min-w-0 truncate text-foreground">{title}</span>
        )}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <PageBody maxHeight={10_000}>{body}</PageBody>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* Option C: compact rows; clicking opens a reader dialog. ------------- */

function OptionDialog() {
  const { toggle, render } = useModeToggle();
  const pages = useContext(PagesContext);
  const [open, setOpen] = useState<Page | null>(null);
  return (
    <Option
      label="C. Reader dialog"
      note="The panel stays compact. Clicking a page opens it rendered in a dialog, with a link to the site. Most room for long pages."
      toggle={toggle}
    >
      <ToolLine state="done" icon={<Globe />} title="Read 2 pages" defaultOpen>
        <ToolPanel>
          <ToolRows>
            {pages.map((page) => {
              const summary = summarizePage(page.markdown);
              return (
                <ToolRow
                  key={page.url}
                  icon={<Favicon url={page.url} />}
                  title={summary.title ?? domain(page.url)}
                  description={summary.excerpt ?? undefined}
                  meta={domain(page.url)}
                  onClick={() => setOpen(page)}
                />
              );
            })}
          </ToolRows>
        </ToolPanel>
      </ToolLine>
      <PageReaderDialog
        page={open && { url: open.url, rawContent: open.markdown }}
        onClose={() => setOpen(null)}
      >
        {render}
      </PageReaderDialog>
    </Option>
  );
}

function Option({
  label,
  note,
  toggle,
  children,
}: {
  label: string;
  note: string;
  toggle: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">{label}</span>
          <span className="text-xs text-muted-foreground">{note}</span>
        </div>
        {toggle}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

/** The pages every option shows: the mock ones, or real ones from your chats. */
const PagesContext = createContext<Page[]>(PAGES);

/** Fetched pages from the most recent chat that read any. */
function useRealPages() {
  const utils = trpc.useUtils();
  const [state, setState] = useState<
    | { status: "idle" | "loading" | "none" }
    | { status: "ready"; pages: Page[]; thread: string }
  >({ status: "idle" });

  const load = async () => {
    setState({ status: "loading" });
    const { threads } = await utils.threads.list.fetch({});
    for (const thread of threads.slice(0, 40)) {
      const { messages } = await utils.threads.getHistory.fetch({
        threadId: thread.id,
      });
      const pages: Page[] = [];
      for (const message of messages as { content?: { parts?: unknown[] } }[]) {
        for (const part of message.content?.parts ?? []) {
          const call = (
            part as { toolInvocation?: { toolName: string; result?: unknown } }
          ).toolInvocation;
          if (call?.toolName === "webFetch" && Array.isArray(call.result)) {
            for (const r of call.result as {
              url: string;
              rawContent: string;
            }[]) {
              pages.push({ url: r.url, markdown: r.rawContent });
            }
          }
        }
      }
      if (pages.length) {
        setState({ status: "ready", pages, thread: thread.title ?? "a chat" });
        return;
      }
    }
    setState({ status: "none" });
  };
  return { state, load, reset: () => setState({ status: "idle" }) };
}

export function PageContentOptions() {
  const real = useRealPages();
  const pages = real.state.status === "ready" ? real.state.pages : PAGES;
  return (
    <PagesContext.Provider value={pages}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {real.state.status === "ready" ? (
            <>
              <span>
                Showing {real.state.pages.length} real pages from “
                {real.state.thread}”.
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-xs"
                onClick={real.reset}
              >
                Back to mock pages
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={real.state.status === "loading"}
                onClick={() => void real.load()}
              >
                {real.state.status === "loading"
                  ? "Looking through your chats…"
                  : "Use real pages"}
              </Button>
              <span>
                {real.state.status === "none"
                  ? "None of your recent chats read a web page."
                  : "Loads the pages read in your most recent chat that read any."}
              </span>
            </>
          )}
        </div>
        <OptionExpand />
        <OptionTabs />
        <OptionDialog />
      </div>
    </PagesContext.Provider>
  );
}
