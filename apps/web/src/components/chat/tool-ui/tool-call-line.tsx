import { ToolLine } from "./tool-line";
import { specFor, type ToolCall, type ToolContext } from "./tools";

/** A single tool call, rendered by its tool's entry. */
export function ToolCallLine({
  call,
  ctx = {},
  defaultOpen,
  onOpenChange,
}: {
  call: ToolCall;
  ctx?: ToolContext;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const spec = specFor(call.tool);
  // A call has no output until it finishes; ignore any that's there early.
  if (call.state === "running" && call.output !== undefined) {
    call = { ...call, output: undefined };
  }
  const title =
    call.state === "running"
      ? spec.running(call, ctx)
      : call.state === "interrupted"
        ? spec.interrupted
        : call.state === "error"
          ? spec.failed(call, ctx)
          : spec.done(call, ctx);

  const subtitle =
    call.state === "error"
      ? call.error
      : spec.subtitle?.(call, ctx) || undefined;
  const panel = call.state === "done" ? spec.panel?.(call, ctx) : undefined;

  return (
    <ToolLine
      tool={call.tool}
      state={call.state}
      title={title}
      subtitle={subtitle}
      icon={spec.icon}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      {panel ?? undefined}
    </ToolLine>
  );
}
