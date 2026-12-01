import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { ToolLine } from "./tool-line";
import {
  specFor,
  ToolCallLine,
  type ToolCall,
  type ToolContext,
} from "./tools";

/** Height of one collapsed tool line plus the gap under it, in px. */
const ROW_HEIGHT = 28;

/** Splits calls into runs of the same tool back to back. */
export function runsOf(calls: ToolCall[]): ToolCall[][] {
  const runs: ToolCall[][] = [];
  for (const call of calls) {
    const last = runs.at(-1);
    if (last && last[0]!.tool === call.tool) last.push(call);
    else runs.push([call]);
  }
  return runs;
}

/**
 * A sequence of tool calls. Any run of `threshold` or more calls to the
 * same tool collapses into one line ("Saved 6 links to # Research").
 *
 * Collapsed by default, but never collapsed against the reader: once they
 * open a group it stays open as more calls arrive, and if they had opened
 * one of the calls before the run grew into a group, the group starts open.
 * An open group shows at most `visibleRows` lines and scrolls inside that.
 */
export function ToolCalls({
  calls,
  threshold,
  visibleRows = 7,
  ctx,
}: {
  calls: ToolCall[];
  threshold: number;
  visibleRows?: number;
  ctx?: ToolContext;
}) {
  // Calls the reader has opened, so a run that becomes a group opens too.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const track = useCallback(
    (id: string) => (open: boolean) =>
      setOpened((prev) => {
        const next = new Set(prev);
        if (open) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );

  return (
    <div className="flex flex-col gap-2">
      {runsOf(calls).map((run) =>
        run.length >= threshold ? (
          <ToolRun
            // Keyed by the run's first call, so the group (and whether it
            // is open) survives new calls joining it.
            key={run[0]!.id}
            calls={run}
            ctx={ctx}
            visibleRows={visibleRows}
            defaultOpen={run.some((c) => opened.has(c.id))}
            onCallOpenChange={track}
          />
        ) : (
          run.map((call) => (
            <ToolCallLine
              key={call.id}
              call={call}
              ctx={ctx}
              defaultOpen={opened.has(call.id)}
              onOpenChange={track(call.id)}
            />
          ))
        ),
      )}
    </div>
  );
}

function ToolRun({
  calls,
  ctx = {},
  visibleRows,
  defaultOpen,
  onCallOpenChange,
}: {
  calls: ToolCall[];
  ctx?: ToolContext;
  visibleRows: number;
  defaultOpen: boolean;
  onCallOpenChange: (id: string) => (open: boolean) => void;
}) {
  const spec = specFor(calls[0]!.tool);
  const running = calls.find((c) => c.state === "running");
  const finished = calls.filter((c) => c.state !== "running");
  const failed = calls.filter((c) => c.state === "error").length;

  // While the run is going we don't know how long it will be, so count
  // what's done rather than "n of m".
  const title = running ? spec.running(running, ctx) : spec.group(calls, ctx);
  const done = finished.length - failed;
  const subtitle = running
    ? done > 0
      ? `${done} done`
      : undefined
    : failed
      ? `${failed} failed`
      : undefined;

  return (
    <ToolLine
      state={running ? "running" : "done"}
      title={title}
      subtitle={subtitle}
      icon={spec.icon}
      defaultOpen={defaultOpen}
      openWhileRunning
    >
      <RunList
        calls={calls}
        ctx={ctx}
        visibleRows={visibleRows}
        onCallOpenChange={onCallOpenChange}
      />
    </ToolLine>
  );
}

/**
 * The calls inside an open group: at most `visibleRows` lines tall, then it
 * scrolls. It follows the newest call, unless the reader has scrolled up to
 * look at an earlier one.
 */
function RunList({
  calls,
  ctx,
  visibleRows,
  onCallOpenChange,
}: {
  calls: ToolCall[];
  ctx: ToolContext;
  visibleRows: number;
  onCallOpenChange: (id: string) => (open: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  // Start at the newest call when it opens.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  // Keep following as calls arrive, if the reader is still at the bottom.
  const lastId = calls.at(-1)?.id;
  const lastState = calls.at(-1)?.state;
  // Instant, not smooth: a smooth scroll fires scroll events on its way
  // down, which would read as the reader scrolling up and stop following.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [lastId, lastState]);

  return (
    <div
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget;
        following.current =
          el.scrollHeight - el.scrollTop - el.clientHeight < ROW_HEIGHT / 2;
      }}
      style={{ maxHeight: visibleRows * ROW_HEIGHT }}
      className="ml-2 flex flex-col gap-2 overflow-y-auto overscroll-contain border-l pr-1 pl-3"
    >
      {calls.map((call) => (
        <ToolCallLine
          key={call.id}
          call={call}
          ctx={ctx}
          onOpenChange={onCallOpenChange(call.id)}
        />
      ))}
    </div>
  );
}
