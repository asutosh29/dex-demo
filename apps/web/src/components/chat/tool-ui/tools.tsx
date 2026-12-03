import type { ReactNode } from "react";
import {
  BookmarkPlus,
  FileText,
  FolderPlus,
  Folders,
  Globe,
  Hash,
  Library,
  Repeat,
  Search,
  Wrench,
} from "@repo/ui/icons";
import { domain } from "~/lib/chat/domain";
import { collectionCounts } from "~/lib/chat/collection-tree";
import { Favicon } from "./favicon";
import type { FetchedPage } from "./page-reader";
import { CollectionRows } from "./collection-rows";
import type { ToolLineState } from "./tool-line";
import { PanelQuery, ToolPanel, ToolRow, ToolRows } from "./tool-panel";
import { EchoPanel, ItemRows, WebFetchPanel } from "./tool-panels";

/*
 * Shapes of what each agent tool takes and returns, as they arrive in the
 * chat stream. They mirror the server's tool definitions
 * (apps/server/src/services/dex/*, mastra/tools/web-*.ts).
 */
export type Placement = {
  id: string;
  name: string;
  parent: { id: string; name: string } | null;
};
export type ToolItem = {
  id: string;
  title: string;
  url: string;
  tldr: string;
  tags: string[];
  placements?: Placement[];
};
export type ToolCollection = {
  id: string;
  title: string;
  parentId: string | null;
};
/** What the testEcho debug tool returns (agent.service.ts). */
export type EchoOutput = {
  echoedMessage: string;
  timestamp: string;
  serverName: string;
};
export type WebResult = {
  title: string | null;
  url: string;
  content: string;
  publishedDate?: string;
};

export type ToolName =
  | "searchItems"
  | "getCollectionItems"
  | "getItemsById"
  | "viewCollections"
  | "addItemToCollection"
  | "createCollection"
  | "webSearch"
  | "webFetch"
  | "testEcho";

export type ToolCall = {
  id: string;
  tool: ToolName | (string & {});
  state: ToolLineState;
  input?: Record<string, unknown>;
  output?: unknown;
  /** Why the call failed, in plain words. */
  error?: string;
};

/** Things a panel can do outside itself, like opening an item's preview. */
export type ToolContext = {
  onOpenItem?: (item: ToolItem) => void;
  /** Collection titles by id, to show names instead of ids. */
  collectionTitles?: Record<string, string>;
};

type ToolSpec = {
  icon: ReactNode;
  running: (call: ToolCall, ctx: ToolContext) => string;
  done: (call: ToolCall, ctx: ToolContext) => string;
  failed: (call: ToolCall, ctx: ToolContext) => string;
  interrupted: string;
  subtitle?: (call: ToolCall, ctx: ToolContext) => ReactNode;
  panel?: (call: ToolCall, ctx: ToolContext) => ReactNode;
  /** One line standing for `calls.length` calls of this tool in a row. */
  group: (calls: ToolCall[], ctx: ToolContext) => string;
};

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

const shorten = (text: string, max = 48) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const placementLabel = (p: Placement) =>
  p.parent ? `${p.parent.name} / ${p.name}` : p.name;

const collectionName = (id: unknown, ctx: ToolContext) =>
  typeof id === "string" ? (ctx.collectionTitles?.[id] ?? "a collection") : "";

/** Collections in a viewCollections output. */
const listedOf = (output: unknown): ToolCollection[] =>
  (output as { collections?: ToolCollection[] } | undefined)?.collections ?? [];

/** Items in a tool's output: top level for search, under `collection` for get_collection_items. */
const itemsOf = (output: unknown): ToolItem[] => {
  const out = output as
    { items?: ToolItem[]; collection?: { items?: ToolItem[] } } | undefined;
  return out?.items ?? out?.collection?.items ?? [];
};

const SPECS: Record<ToolName, ToolSpec> = {
  searchItems: {
    icon: <Search />,
    running: () => "Searching your items…",
    done: (c) => `Found ${plural(itemsOf(c.output).length, "item")}`,
    failed: () => "Search failed",
    interrupted: "Search interrupted",
    subtitle: (c) => `“${String(c.input?.query ?? "")}”`,
    panel: (c, ctx) => (
      <ToolPanel
        header={
          <PanelQuery
            label="Searched for"
            query={String(c.input?.query ?? "")}
          />
        }
        raw={{ input: c.input, output: c.output }}
      >
        <ItemRows items={itemsOf(c.output)} ctx={ctx} />
      </ToolPanel>
    ),
    group: (calls) => `Ran ${plural(calls.length, "search", "searches")}`,
  },

  getCollectionItems: {
    icon: <Library />,
    running: (c, ctx) =>
      `Reading ${collectionName(c.input?.collectionId, ctx)}…`,
    done: (c) => `Read ${plural(itemsOf(c.output).length, "item")}`,
    failed: () => "Couldn't read the collection",
    interrupted: "Reading interrupted",
    subtitle: (c, ctx) => (
      <span className="inline-flex items-center gap-0.5">
        <Hash className="size-3" />
        {collectionName(c.input?.collectionId, ctx)}
      </span>
    ),
    panel: (c, ctx) => (
      <ToolPanel raw={{ input: c.input, output: c.output }}>
        <ItemRows items={itemsOf(c.output)} ctx={ctx} />
      </ToolPanel>
    ),
    group: (calls) => `Read ${plural(calls.length, "collection")}`,
  },

  getItemsById: {
    icon: <FileText />,
    running: (c) =>
      `Opening ${plural((c.input?.itemIds as unknown[] | undefined)?.length ?? 0, "item")}…`,
    done: (c) => `Opened ${plural(itemsOf(c.output).length, "item")}`,
    failed: () => "Couldn't open those items",
    interrupted: "Opening interrupted",
    panel: (c, ctx) => (
      <ToolPanel raw={{ input: c.input, output: c.output }}>
        <ItemRows items={itemsOf(c.output)} ctx={ctx} />
      </ToolPanel>
    ),
    group: (calls) =>
      `Opened ${plural(
        calls.reduce((n, c) => n + itemsOf(c.output).length, 0),
        "item",
      )}`,
  },

  viewCollections: {
    icon: <Folders />,
    running: () => "Looking at your collections…",
    // The title counts the rows the panel shows; sub-collections go in
    // the subtitle.
    done: (c) =>
      `Viewed ${plural(collectionCounts(listedOf(c.output)).rows, "collection")}`,
    subtitle: (c) => {
      if (c.state !== "done") return undefined;
      const { subs } = collectionCounts(listedOf(c.output));
      return subs ? plural(subs, "sub-collection") : undefined;
    },
    failed: () => "Couldn't list collections",
    interrupted: "Listing interrupted",
    panel: (c) => (
      <ToolPanel raw={{ output: c.output }}>
        <CollectionRows collections={listedOf(c.output)} />
      </ToolPanel>
    ),
    group: (calls) => `Looked at collections ${calls.length}×`,
  },

  addItemToCollection: {
    icon: <BookmarkPlus />,
    running: (c) => `Adding ${domain(String(c.input?.url ?? ""))}…`,
    done: (c) => {
      const out = c.output as
        { item?: ToolItem; alreadyExisted?: boolean } | undefined;
      const title = shorten(
        out?.item?.title ?? domain(String(c.input?.url ?? "")),
        40,
      );
      return out?.alreadyExisted
        ? `Already saved “${title}”`
        : `Saved “${title}”`;
    },
    failed: (c) => `Couldn't add ${domain(String(c.input?.url ?? ""))}`,
    interrupted: "Adding interrupted",
    subtitle: (c) => {
      const p = (c.output as { item?: ToolItem })?.item?.placements?.[0];
      return p ? `→ # ${placementLabel(p)}` : undefined;
    },
    panel: (c, ctx) => {
      const item = (c.output as { item?: ToolItem })?.item;
      if (!item) return null;
      return (
        <ToolPanel raw={{ input: c.input, output: c.output }}>
          <div className="flex flex-col gap-2 p-3">
            <button
              type="button"
              disabled={!ctx.onOpenItem}
              onClick={() => ctx.onOpenItem?.(item)}
              className="text-left font-medium text-foreground enabled:hover:underline"
            >
              {item.title}
            </button>
            <span className="truncate text-xs text-muted-foreground">
              {item.url}
            </span>
            <p className="m-0 line-clamp-3 text-xs text-muted-foreground">
              {item.tldr}
            </p>
            <div className="flex flex-wrap gap-1">
              {item.tags.slice(0, 6).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                >
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        </ToolPanel>
      );
    },
    group: (calls) => {
      const targets = new Set(
        calls
          .map(
            (c) =>
              (c.output as { item?: ToolItem })?.item?.placements?.[0]?.name,
          )
          .filter(Boolean),
      );
      const where = targets.size === 1 ? ` to # ${[...targets][0]}` : "";
      return `Saved ${plural(calls.length, "link")}${where}`;
    },
  },

  createCollection: {
    icon: <FolderPlus />,
    running: (c) => `Creating “${String(c.input?.title ?? "")}”…`,
    done: (c) => `Created # ${String(c.input?.title ?? "")}`,
    failed: (c) => `Couldn't create “${String(c.input?.title ?? "")}”`,
    interrupted: "Creating interrupted",
    subtitle: (c, ctx) =>
      c.input?.parentId
        ? `inside # ${collectionName(c.input.parentId, ctx)}`
        : undefined,
    group: (calls) => `Created ${plural(calls.length, "collection")}`,
  },

  webSearch: {
    icon: <Globe />,
    running: () => "Searching the web…",
    done: (c) =>
      `Found ${plural((c.output as WebResult[] | undefined)?.length ?? 0, "result")}`,
    failed: () => "Web search failed",
    interrupted: "Web search interrupted",
    subtitle: (c) => `“${String(c.input?.query ?? "")}”`,
    panel: (c) => (
      <ToolPanel
        header={
          <PanelQuery
            label="Searched the web for"
            query={String(c.input?.query ?? "")}
          />
        }
        raw={{ input: c.input, output: c.output }}
      >
        <ToolRows>
          {((c.output as WebResult[] | undefined) ?? []).map((r) => (
            <ToolRow
              key={r.url}
              icon={<Favicon url={r.url} />}
              title={r.title ?? domain(r.url)}
              meta={r.publishedDate ?? domain(r.url)}
              onClick={() => window.open(r.url, "_blank", "noopener")}
            />
          ))}
        </ToolRows>
      </ToolPanel>
    ),
    group: (calls) => `Searched the web ${calls.length}×`,
  },

  webFetch: {
    icon: <Globe />,
    running: (c) => {
      const urls = (c.input?.urls as string[] | undefined) ?? [];
      return urls.length === 1
        ? `Reading ${domain(urls[0]!)}…`
        : `Reading ${plural(urls.length, "page")}…`;
    },
    done: (c) => {
      const pages = (c.output as { url: string }[] | undefined) ?? [];
      return pages.length === 1
        ? `Read ${domain(pages[0]!.url)}`
        : `Read ${plural(pages.length, "page")}`;
    },
    failed: () => "Couldn't read that page",
    interrupted: "Reading interrupted",
    panel: (c) => (
      <WebFetchPanel
        pages={(c.output as FetchedPage[] | undefined) ?? []}
        raw={{ input: c.input, output: c.output }}
      />
    ),
    group: (calls) => `Read ${plural(calls.length, "page")}`,
  },

  // A debug tool: the agent calls it when asked to test. The panel puts
  // what was sent beside what came back.
  testEcho: {
    icon: <Repeat />,
    running: () => "Echoing…",
    done: () => "Echoed your message",
    failed: () => "Echo failed",
    interrupted: "Echo interrupted",
    subtitle: (c) =>
      c.state === "done"
        ? (c.output as EchoOutput | undefined)?.serverName
        : undefined,
    panel: (c) => (
      <EchoPanel
        sent={String(c.input?.message ?? "")}
        output={c.output as EchoOutput | undefined}
        raw={{ input: c.input, output: c.output }}
      />
    ),
    group: (calls) => `Echoed ${calls.length}×`,
  },
};

/** Any tool we have no entry for: its name, its first inputs, raw output. */
const FALLBACK: ToolSpec = {
  icon: <Wrench />,
  running: (c) => `Running ${c.tool}…`,
  done: (c) => `Ran ${c.tool}`,
  failed: (c) => `${c.tool} failed`,
  interrupted: "Tool interrupted",
  subtitle: (c) =>
    Object.entries(c.input ?? {})
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .slice(0, 2)
      .map(
        ([k, v]) =>
          `${k}: ${shorten(typeof v === "string" ? v : JSON.stringify(v), 28)}`,
      )
      .join("  "),
  panel: (c) => (
    <ToolPanel>
      <pre className="m-0 overflow-x-auto p-3 font-mono text-xs leading-relaxed whitespace-pre text-foreground/85">
        {JSON.stringify(c.output, null, 2)}
      </pre>
    </ToolPanel>
  ),
  group: (calls) => `Ran ${calls[0]?.tool} ${calls.length}×`,
};

export function specFor(tool: string): ToolSpec {
  return (SPECS as Record<string, ToolSpec>)[tool] ?? FALLBACK;
}
