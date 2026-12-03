import { useEffect, useState } from "react";
import { ArrowUp, ChevronDown, Gift } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { clearSpotlight, spotlight } from "./tour";

/** Starter prompts, answerable from the seeded links. */
const STARTERS = [
  "What's in my Welcome to Dex collection?",
  "How does a mechanical watch work?",
  "How do I connect Dex to Claude?",
  "Show me something fun I saved",
];

export type ChatLayout = "centered" | "bottom";

function PromptBox({
  text,
  onText,
}: {
  text: string;
  onText: (text: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-3">
      <textarea
        value={text}
        onChange={(e) => onText(e.target.value)}
        placeholder="Ask dex"
        rows={2}
        className="resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Gift className="size-3.5" />
          DeepSeek V4.1 Flash (free)
          <ChevronDown className="size-3" />
        </span>
        <button
          type="button"
          data-tour="send"
          disabled={!text.trim()}
          onClick={clearSpotlight}
          aria-label="Send"
          className="flex size-7 items-center justify-center rounded-md bg-foreground text-background transition-opacity disabled:opacity-40"
        >
          <ArrowUp className="size-4" />
        </button>
      </div>
    </div>
  );
}

function Starters({
  onPick,
  align,
}: {
  onPick: (text: string) => void;
  align: "center" | "start";
}) {
  return (
    <div
      data-tour="starters"
      className={cn(
        "flex flex-wrap gap-2",
        align === "center" ? "justify-center" : "justify-start",
      )}
    >
      {STARTERS.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onPick(s)}
          className="rounded-full border bg-background px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

/**
 * The new-chat page with starter chips and a mock prompt box. "centered"
 * puts the box under the greeting; "bottom" docks it where a thread's
 * box sits, with the chips just above it.
 */
export function ChatStart({
  name,
  prompt,
  layout = "centered",
  guide = false,
}: {
  name: string;
  /** Prefilled from the dashboard's "Ask Dex" card. */
  prompt?: string;
  layout?: ChatLayout;
  /** Arrived from the tour: point at the starter questions. */
  guide?: boolean;
}) {
  // The parent keys this by prompt, so a new prompt starts it fresh.
  const [text, setText] = useState(prompt ?? "");

  useEffect(() => {
    if (guide)
      requestAnimationFrame(() =>
        spotlight({
          element: '[data-tour="starters"]',
          title: "Pick a question",
          description: "Each one can be answered from the links Dex gave you.",
        }),
      );
    return clearSpotlight;
  }, [guide]);

  // A picked starter fills the box; point at send so it's clear the
  // question is ready to go.
  const pick = (starter: string) => {
    setText(starter);
    requestAnimationFrame(() =>
      spotlight({
        element: '[data-tour="send"]',
        title: "Let the agent handle it",
        description:
          "Send it and watch Dex search your saves, read the pages and answer.",
      }),
    );
  };

  const greeting = (
    <div className="flex flex-col items-center gap-2 text-center">
      <h1 className="text-4xl font-medium text-muted-foreground">Hi {name}!</h1>
      <h2 className="text-5xl font-semibold tracking-tight">
        What should we explore?
      </h2>
    </div>
  );

  if (layout === "bottom") {
    return (
      <div className="flex flex-1 flex-col px-6">
        <div className="flex flex-1 items-center justify-center py-12">
          {greeting}
        </div>
        <div className="sticky bottom-0 mx-auto flex w-full max-w-2xl flex-col gap-3 bg-background pt-2 pb-6">
          <Starters onPick={pick} align="start" />
          <PromptBox text={text} onText={setText} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-12">
      {greeting}
      <div className="flex w-full max-w-2xl flex-col gap-3">
        <PromptBox text={text} onText={setText} />
        <Starters onPick={pick} align="center" />
      </div>
    </div>
  );
}
