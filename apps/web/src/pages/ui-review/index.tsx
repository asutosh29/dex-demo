import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Button } from "@repo/ui/components/ui/button";
import { Pause, Play, RotateCcw } from "@repo/ui/icons";
import { trpc, type RouterOutputs } from "~/lib/trpc";
import {
  type ToolCall,
  type ToolContext,
  type ToolItem,
} from "~/components/chat/tool-ui/tools";
import { ToolCallLine } from "~/components/chat/tool-ui/tool-call-line";
import { ToolCalls } from "~/components/chat/tool-ui/tool-group";
import { ChatErrorCallout } from "~/components/chat/tool-ui/chat-error-callout";
import { PageContentOptions } from "./page-content-options";
import { CollectionListOptions } from "./collection-list-options";
import {
  addCall,
  COLLECTION_TITLES,
  ERRORS,
  EVERY_TOOL,
  ITEMS,
  STATES,
} from "./mock-data";

const PreviewDialog = lazy(
  () =>
    import("~/components/dashboard/collections/collection-card/preview-dialog"),
);

type RecentItem = RouterOutputs["items"]["getRecents"][number];

/**
 * Review page for the chat's tool-call UI. Everything here is mock data
 * shaped like real tool output; nothing calls the agent.
 */
export default function UiReview() {
  const ctx: ToolContext = { collectionTitles: COLLECTION_TITLES };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-14 px-6 py-10">
      <header className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="font-display text-3xl">Chat tool UI</h1>
          <Link
            to="/ui/chat"
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            Full chat demo →
          </Link>
        </div>
        <p className="text-muted-foreground">
          Review page for tool calls in chat. Mock data, no agent calls. Every
          line starts collapsed; click one to open it.
        </p>
      </header>

      <Section
        title="States"
        note="One tool in each state: running (shimmer), done, interrupted, failed."
      >
        <div className="flex flex-col gap-3">
          {STATES.map((call) => (
            <Labeled key={call.id} label={call.state}>
              <ToolCallLine call={call} ctx={ctx} />
            </Labeled>
          ))}
        </div>
      </Section>

      <Section
        title="Every tool"
        note="Each agent tool, finished. The last one has no entry of its own, so it uses the fallback: name, first two inputs, raw output."
      >
        <div className="flex flex-col gap-3">
          {EVERY_TOOL.map((call) => (
            <Labeled key={call.id} label={call.tool}>
              <ToolCallLine call={call} ctx={ctx} />
            </Labeled>
          ))}
        </div>
      </Section>

      <Section
        title="Every tool, running"
        note="The same tools while they run."
      >
        <div className="flex flex-col gap-3">
          {EVERY_TOOL.map((call) => (
            <ToolCallLine
              key={call.id}
              call={{ ...call, state: "running" }}
              ctx={ctx}
            />
          ))}
        </div>
      </Section>

      <Section
        title="Grouping"
        note="The agent saves links one call at a time. A run of the same tool this long or longer collapses into one line."
      >
        <GroupingSimulation ctx={ctx} />
      </Section>

      <Section
        title="Page content (options)"
        note="Show the markdown the web search and page-reading tools return, not only a summary. Three ways to do it; each can render the markdown as returned or cleaned (nav rows, images, boilerplate removed)."
      >
        <PageContentOptions />
      </Section>

      <Section
        title="Sub-collections"
        note="Each collection opens into its sub-collections as a tree; on hover, the arrow beside the chevron opens the collection. The title counts top-level rows, with sub-collections in the subtitle."
      >
        <CollectionListOptions />
      </Section>

      <Section
        title="Errors"
        note="Replaces the plain error line and “Try again” at the end of a chat. Tool-level failures stay on their own line (see States)."
      >
        <div className="flex flex-col gap-3">
          {ERRORS.map((e) => (
            <ChatErrorCallout
              key={e.title}
              title={e.title}
              description={e.description}
              onRetry={() => {}}
              action={
                e.settingsLink ? (
                  <Button asChild size="sm" variant="ghost">
                    <Link to="/settings/model-keys">Model keys</Link>
                  </Button>
                ) : undefined
              }
            />
          ))}
        </div>
      </Section>

      <Section
        title="Open a result (experiment)"
        note="Your real recent items, shown as a search result. Click a row to open the same preview as the dashboard."
      >
        <PreviewExperiment />
      </Section>
    </div>
  );
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 border-b pb-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{note}</p>
      </div>
      {children}
    </section>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] items-start gap-3">
      <code className="truncate pt-0.5 text-xs text-muted-foreground/70">
        {label}
      </code>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * Streams a turn the way the agent runs it: look at collections, save N
 * links one after another, then search. Calls arrive running and finish.
 */
function GroupingSimulation({ ctx }: { ctx: ToolContext }) {
  const [threshold, setThreshold] = useState(3);
  const [saves, setSaves] = useState(6);
  const [visibleRows, setVisibleRows] = useState(7);
  // Bumped on replay so a fresh run starts with nothing opened.
  const [playthrough, setPlaythrough] = useState(0);
  const [step, setStep] = useState(Infinity);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number>(undefined);

  // The whole turn: each call appears running, then finishes.
  const script = useMemo<ToolCall[]>(
    () => [
      { ...EVERY_TOOL[3]!, id: "sim-view" },
      ...Array.from({ length: saves }, (_, i) => addCall(i)),
      { ...EVERY_TOOL[0]!, id: "sim-search" },
    ],
    [saves],
  );
  const totalSteps = script.length * 2;

  const calls = useMemo(() => {
    const shown = Math.min(step, totalSteps);
    return script
      .slice(0, Math.ceil(shown / 2))
      .map((call, i) =>
        i * 2 + 1 === shown ? { ...call, state: "running" as const } : call,
      );
  }, [script, step, totalSteps]);

  useEffect(() => {
    if (!playing || step >= totalSteps) return;
    timer.current = window.setTimeout(
      () => {
        setStep((s) => s + 1);
        // The last step stops playback; done here rather than in the
        // effect body, so it doesn't set state during an effect.
        if (step + 1 >= totalSteps) setPlaying(false);
      },
      step % 2 ? 650 : 180,
    );
    return () => window.clearTimeout(timer.current);
  }, [playing, step, totalSteps]);

  const play = () => {
    if (step >= totalSteps) {
      setStep(0);
      setPlaythrough((n) => n + 1);
    }
    setPlaying(true);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 rounded-xl border bg-muted/30 p-4 sm:grid-cols-3">
        <Slider
          label="Collapse a run at"
          value={threshold}
          min={2}
          max={8}
          onChange={setThreshold}
          format={(v) => `${v}+ calls in a row`}
        />
        <Slider
          label="Links the agent saves"
          value={saves}
          min={1}
          max={12}
          onChange={(v) => {
            setSaves(v);
            setStep(Infinity);
            setPlaying(false);
          }}
          format={(v) => `${v} calls`}
        />
        <Slider
          label="Open group shows"
          value={visibleRows}
          min={2}
          max={8}
          onChange={setVisibleRows}
          format={(v) => `${v} rows, then scrolls`}
        />
        <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
          <Button size="sm" onClick={playing ? () => setPlaying(false) : play}>
            {playing ? <Pause /> : <Play />}
            {playing ? "Pause" : step >= totalSteps ? "Replay" : "Play"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setPlaying(false);
              setStep(Infinity);
            }}
          >
            <RotateCcw />
            Show finished
          </Button>
          <span className="ml-auto text-xs text-muted-foreground">
            {saves >= threshold
              ? `${saves} saves collapse into one line`
              : `${saves} saves stay separate (below ${threshold})`}
            {" · "}open the group while it plays: it stays open
          </span>
        </div>
      </div>

      <div className="min-h-40 rounded-xl border p-4">
        <ToolCalls
          key={playthrough}
          calls={calls}
          threshold={threshold}
          visibleRows={visibleRows}
          ctx={ctx}
        />
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm">
      <span className="flex justify-between">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{format(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-foreground"
      />
    </label>
  );
}

function PreviewExperiment() {
  const { data: recents, isLoading } = trpc.items.getRecents.useQuery({
    limit: 6,
  });
  const [open, setOpen] = useState<RecentItem | null>(null);

  // Real items so the preview can load them; fall back to mock rows.
  const items: ToolItem[] = recents?.length
    ? recents.map((r) => ({
        id: r.id,
        title: r.title,
        url: r.url,
        tldr: r.tldr ?? "",
        tags: r.tags ?? [],
        placements: r.collectionTitle
          ? [{ id: r.id, name: r.collectionTitle, parent: null }]
          : [],
      }))
    : ITEMS;

  const call: ToolCall = {
    id: "preview",
    tool: "searchItems",
    state: "done",
    input: { query: "recent saves" },
    output: { items },
  };

  return (
    <div className="flex flex-col gap-2">
      {isLoading ? (
        <span className="text-sm text-muted-foreground">
          Loading your items…
        </span>
      ) : (
        <ToolCallLine
          call={call}
          defaultOpen
          ctx={{
            onOpenItem: (item) =>
              setOpen(recents?.find((r) => r.id === item.id) ?? null),
          }}
        />
      )}
      {open && (
        <Suspense fallback={null}>
          <PreviewDialog
            open
            onOpenChange={(o) => !o && setOpen(null)}
            item={open}
          />
        </Suspense>
      )}
    </div>
  );
}
