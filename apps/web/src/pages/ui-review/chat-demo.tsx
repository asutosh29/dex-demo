import { Fragment, useEffect, useRef, useState } from "react";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@repo/ui/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@repo/ui/components/ai-elements/message";
import { Shimmer } from "@repo/ui/components/ai-elements/shimmer";
import { Button } from "@repo/ui/components/ui/button";
import { ArrowUp, RotateCcw, Square, TriangleAlert } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { ToolCalls } from "~/components/chat/tool-ui/tool-group";
import { ChatErrorCallout } from "~/components/chat/tool-ui/chat-error-callout";
import type { ToolCall, ToolContext } from "~/components/chat/tool-ui/tools";
import { addCall, COLLECTION_TITLES, EVERY_TOOL } from "./mock-data";

/* ------------------------------------------------------------------ */
/* A scripted chat session, rendered with the real chat building blocks. */
/* ------------------------------------------------------------------ */

type Part =
  { kind: "text"; text: string } | { kind: "tools"; calls: ToolCall[] };

type ChatMessage = { id: string; role: "user" | "assistant"; parts: Part[] };

type Status = "idle" | "thinking" | "streaming" | "error";

const ctx: ToolContext = { collectionTitles: COLLECTION_TITLES };
const GROUP_AT = 3;
const VISIBLE_ROWS = 7;

const OPENING: ChatMessage[] = [
  {
    id: "u1",
    role: "user",
    parts: [{ kind: "text", text: "What do I have about agent frameworks?" }],
  },
  {
    id: "a1",
    role: "assistant",
    parts: [
      { kind: "tools", calls: [{ ...EVERY_TOOL[0]!, id: "o-search" }] },
      {
        kind: "text",
        text: "You've saved three things on agent frameworks, all in **Agentic AI / Frameworks, Evals & Production**:\n\n- **AI Agent Frameworks Compared** — LangGraph vs CrewAI vs AutoGen on control, state and production readiness.\n- **LangGraph overview** — the official docs for stateful, long-running agents.\n- **Demystifying evals for AI agents** — how to grade agent transcripts.\n\nWant me to find more to add?",
      },
    ],
  },
];

const SAVE_PROMPT =
  "Yes — find 6 good reads on agent frameworks and save them to Frameworks.";
const SAVE_REPLY =
  "Done. I saved **6 links** to **Agentic AI / Frameworks, Evals & Production**, then searched the collection to check they're all there. The strongest new one is *Building effective agents* — a good place to start before the framework comparisons.";

const ERROR_PROMPT = "Now summarise everything in Frameworks for me.";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ChatDemo() {
  const [messages, setMessages] = useState<ChatMessage[]>(OPENING);
  const [status, setStatus] = useState<Status>("idle");
  const [draft, setDraft] = useState(SAVE_PROMPT);
  const [speed, setSpeed] = useState(1);
  // Bumped to cancel whatever turn is playing.
  const run = useRef(0);

  useEffect(() => () => void run.current++, []);

  const busy = status === "thinking" || status === "streaming";

  /** Plays one assistant turn after `prompt`. Returns false if cancelled. */
  async function play(prompt: string, kind: "save" | "fail") {
    const token = ++run.current;
    const alive = () => run.current === token;
    const wait = (ms: number) => sleep(ms / speed);
    const id = `a-${Date.now()}`;

    setMessages((m) => [
      ...m,
      {
        id: `u-${Date.now()}`,
        role: "user",
        parts: [{ kind: "text", text: prompt }],
      },
    ]);
    setDraft("");
    setStatus("thinking");
    await wait(900);
    if (!alive()) return;

    // The assistant message, edited in place as the turn streams.
    const parts: Part[] = [];
    const push = () =>
      setMessages((m) => {
        const rest = m.filter((x) => x.id !== id);
        return [
          ...rest,
          { id, role: "assistant", parts: parts.map((p) => ({ ...p })) },
        ];
      });

    const tools: ToolCall[] = [];
    parts.push({ kind: "tools", calls: tools });
    setStatus("streaming");

    const callTool = async (call: ToolCall, ms: number) => {
      tools.push({ ...call, state: "running" });
      push();
      await wait(ms);
      if (!alive()) return false;
      tools[tools.length - 1] = call;
      push();
      await wait(160);
      return alive();
    };

    if (kind === "fail") {
      if (!(await callTool({ ...EVERY_TOOL[3]!, id: `${id}-view` }, 700)))
        return;
      tools.push({
        id: `${id}-read`,
        tool: "getCollectionItems",
        state: "running",
        input: { collectionId: "c-fw", limit: 25 },
      });
      push();
      await wait(1400);
      if (!alive()) return;
      tools[tools.length - 1] = {
        ...tools[tools.length - 1]!,
        state: "interrupted",
      };
      push();
      setStatus("error");
      return;
    }

    if (!(await callTool({ ...EVERY_TOOL[3]!, id: `${id}-view` }, 700))) return;
    for (let i = 0; i < 6; i++) {
      if (!(await callTool({ ...addCall(i), id: `${id}-add-${i}` }, 650)))
        return;
    }
    if (!(await callTool({ ...EVERY_TOOL[0]!, id: `${id}-search` }, 600)))
      return;

    // Stream the reply a few words at a time.
    const text: Part = { kind: "text", text: "" };
    parts.push(text);
    for (const word of SAVE_REPLY.split(/(?<= )/)) {
      text.text += word;
      push();
      await wait(35);
      if (!alive()) return;
    }
    setStatus("idle");
    setDraft(ERROR_PROMPT);
  }

  const send = () => {
    if (!draft.trim() || busy) return;
    void play(draft.trim(), draft.trim() === ERROR_PROMPT ? "fail" : "save");
  };

  const stop = () => {
    run.current++;
    setStatus("idle");
  };

  const reset = () => {
    run.current++;
    setMessages(OPENING);
    setStatus("idle");
    setDraft(SAVE_PROMPT);
  };

  const retry = () => {
    // Drop the failed turn and play it again, successfully this time.
    setMessages((m) => m.slice(0, -2));
    void play(SAVE_PROMPT, "save");
  };

  return (
    <div className="flex h-[calc(100svh-3.5rem)] flex-col">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 px-4 pt-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Chat demo</span>
        <span>
          Scripted, no agent calls. Send the prefilled message to play a turn.
        </span>
        <div className="ml-auto flex items-center gap-1">
          {[0.5, 1, 2].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              className={cn(
                "rounded px-1.5 py-0.5 transition-colors",
                speed === s
                  ? "bg-muted text-foreground"
                  : "hover:text-foreground",
              )}
            >
              {s}×
            </button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={() => {
              if (busy) return;
              setDraft(ERROR_PROMPT);
            }}
          >
            <TriangleAlert className="size-3" />
            Error turn
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={reset}
          >
            <RotateCcw className="size-3" />
            Reset
          </Button>
        </div>
      </div>

      <Conversation>
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.map((message) => (
            <Fragment key={message.id}>
              <Message from={message.role}>
                <MessageContent>
                  {message.parts.map((part, i) =>
                    part.kind === "text" ? (
                      <MessageResponse key={i}>{part.text}</MessageResponse>
                    ) : part.calls.length ? (
                      <ToolCalls
                        key={i}
                        calls={part.calls}
                        threshold={GROUP_AT}
                        visibleRows={VISIBLE_ROWS}
                        ctx={ctx}
                      />
                    ) : null,
                  )}
                </MessageContent>
              </Message>
            </Fragment>
          ))}
          {status === "thinking" && (
            <div role="status" className="text-sm">
              <Shimmer>Thinking…</Shimmer>
            </div>
          )}
          {status === "error" && (
            <ChatErrorCallout
              title="Rate limit reached"
              description="You've sent too many messages in a short time. Wait a moment, then try again."
              onRetry={retry}
            />
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="sticky bottom-0 bg-linear-to-t from-background from-50% to-transparent pt-4 pb-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="mx-auto flex w-full max-w-3xl items-end gap-2 rounded-xl border bg-background p-2 pl-4"
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder="Ask Dex"
            className="min-h-10 flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground"
          />
          {busy ? (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={stop}
              aria-label="Stop"
            >
              <Square className="size-3.5" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              disabled={!draft.trim()}
              aria-label="Send"
            >
              <ArrowUp />
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
