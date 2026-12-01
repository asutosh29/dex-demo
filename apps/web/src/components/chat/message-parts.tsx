import { useMemo } from "react";
import type { ToolUIPart, UIMessage } from "ai";
import { MessageResponse } from "@repo/ui/components/ai-elements/message";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@repo/ui/components/ai-elements/reasoning";
import TestEcho, {
  type TestEchoInput,
  type TestEchoOutput,
} from "./gen-ui/test-echo";
import { Loader } from "@repo/ui/icons";
import { TEST_ECHO } from "~/lib/chat/tools/utils";
import { segmentParts, toToolCall, type ToolPart } from "~/lib/chat/tool-calls";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { ToolCalls } from "./tool-ui/tool-group";
import { useItemPreview } from "./tool-ui/item-preview";
import type { ToolContext } from "./tool-ui/tools";

/** Back-to-back calls to one tool that collapse into a single line. */
const GROUP_AT = 3;
/** Lines an open group shows before it scrolls. */
const VISIBLE_ROWS = 7;

/** Tools that render their own UI instead of a tool line. */
const isGenUi = (part: ToolPart) => part.type === `tool-${TEST_ECHO}`;

export const MessageParts = ({
  message,
  isLastMessage,
  isStreaming,
  isStopped = false,
}: {
  message: UIMessage;
  isLastMessage: boolean;
  isStreaming: boolean;
  /** The reader stopped this message's run. */
  isStopped?: boolean;
}) => {
  const reasoningParts = message.parts.filter(
    (part) => part.type === "reasoning",
  );
  const reasoningText = reasoningParts.map((part) => part.text).join("\n\n");
  const hasReasoning = reasoningParts.length > 0;
  // Check if reasoning is still streaming (last part is reasoning on last message)
  const lastPart = message.parts.at(-1);
  const isReasoningStreaming =
    isLastMessage && isStreaming && lastPart?.type === "reasoning";
  // Only the message being streamed can still finish its tool calls; any
  // left running elsewhere were cut off.
  const live = isLastMessage && isStreaming && !isStopped;

  const { data: collections } = useUserCollections();
  // Item rows in tool panels open the same preview as the dashboard.
  const { openItem, preview } = useItemPreview();
  const ctx = useMemo<ToolContext>(
    () => ({
      collectionTitles: Object.fromEntries(
        (collections ?? []).map((c) => [c.id, c.title]),
      ),
      onOpenItem: openItem,
    }),
    [collections, openItem],
  );

  return (
    <>
      {preview}
      {hasReasoning && (
        <Reasoning
          key={`${message.id}-reasoning-${message.id}`}
          isStreaming={isReasoningStreaming}
        >
          <ReasoningTrigger />
          <ReasoningContent>{reasoningText}</ReasoningContent>
        </Reasoning>
      )}
      {segmentParts(message.parts, isGenUi).map((segment) => {
        if (segment.kind === "tools") {
          const calls = segment.parts.map((part) => toToolCall(part, live));
          return (
            <ToolCalls
              // Keyed by the run's first call, so it keeps its state as
              // more calls join.
              key={`${message.id}-tools-${calls[0]!.id}`}
              calls={calls}
              threshold={GROUP_AT}
              visibleRows={VISIBLE_ROWS}
              ctx={ctx}
            />
          );
        }
        const { part, index } = segment;
        if (part.type === "text") {
          return (
            <MessageResponse key={`${message.id}-text-${index}`}>
              {part.text}
            </MessageResponse>
          );
        }
        return (
          <GenUiPart
            key={`${message.id}-tool-${index}`}
            part={part as ToolUIPart}
          />
        );
      })}
    </>
  );
};

// TODO: Abstract this out into a component mapper
function GenUiPart({ part }: { part: ToolUIPart }) {
  if (part.type !== `tool-${TEST_ECHO}`) return null;
  const input = part.input as TestEchoInput;
  const output = part.output as TestEchoOutput;
  switch (part.state) {
    case "input-available":
      return <Loader />;
    case "output-available":
      return <TestEcho input={input} output={output} />;
    case "output-error":
      return <div>Error: {"Some Error"}</div>;
    default:
      return null;
  }
}
