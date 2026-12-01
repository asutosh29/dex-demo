import { useState } from "react";
import { Button } from "@repo/ui/components/ui/button";
import { trpc } from "~/lib/trpc";
import type { ToolCollection } from "~/components/chat/tool-ui/tools";
import { ToolCallLine } from "~/components/chat/tool-ui/tool-call-line";

/* Mock: a list like a real one, in the order the tool returns it. */
const COLLECTIONS: ToolCollection[] = [
  { id: "new", title: "new collection", parentId: null },
  { id: "ai", title: "Agentic AI", parentId: null },
  { id: "ai-fw", title: "Frameworks, Evals & Production", parentId: "ai" },
  { id: "ai-rag", title: "RAG & Memory", parentId: "ai" },
  { id: "ai-1", title: "1. Agentic AI Basics & Overview", parentId: "ai" },
  { id: "ai-2", title: "2. LLM Foundations & Prompting", parentId: "ai" },
  { id: "ai-3", title: "3. Tool Use & Function Calling", parentId: "ai" },
  {
    id: "ai-5",
    title: "5. Planning, Reasoning & Multi-Agent",
    parentId: "ai",
  },
  { id: "re", title: "Research", parentId: null },
  { id: "re-blogs", title: "Blogs", parentId: "re" },
  { id: "re-drafts", title: "Drafts", parentId: "re" },
  { id: "re-blogs-2", title: "Blogs", parentId: "re" },
  // Shared with you on its own: its parent isn't in your list.
  { id: "shared-sub", title: "Reading list", parentId: "someone-elses" },
];

/** Collections from the latest chat that listed them, so the links work. */
function useRealCollections() {
  const utils = trpc.useUtils();
  const [state, setState] = useState<
    | { status: "idle" | "loading" | "none" }
    | { status: "ready"; collections: ToolCollection[]; thread: string }
  >({ status: "idle" });

  const load = async () => {
    setState({ status: "loading" });
    const { threads } = await utils.threads.list.fetch({});
    for (const thread of threads.slice(0, 40)) {
      const { messages } = await utils.threads.getHistory.fetch({
        threadId: thread.id,
      });
      let found: ToolCollection[] | null = null;
      for (const message of messages as { content?: { parts?: unknown[] } }[]) {
        for (const part of message.content?.parts ?? []) {
          const call = (
            part as { toolInvocation?: { toolName: string; result?: unknown } }
          ).toolInvocation;
          const result = call?.result as
            { collections?: ToolCollection[] } | undefined;
          if (
            /^view_?collections$/i.test(call?.toolName ?? "") &&
            Array.isArray(result?.collections)
          ) {
            found = result.collections;
          }
        }
      }
      if (found?.length) {
        setState({
          status: "ready",
          collections: found,
          thread: thread.title ?? "a chat",
        });
        return;
      }
    }
    setState({ status: "none" });
  };
  return { state, load, reset: () => setState({ status: "idle" }) };
}

/** The chat's collections line, with mock or your real collections. */
export function CollectionListOptions() {
  const real = useRealCollections();
  const collections =
    real.state.status === "ready" ? real.state.collections : COLLECTIONS;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        {real.state.status === "ready" ? (
          <>
            <span>Showing your collections from “{real.state.thread}”.</span>
            <Button size="sm" variant="outline" onClick={real.reset}>
              Back to mock collections
            </Button>
          </>
        ) : (
          <>
            <span>
              {real.state.status === "none"
                ? "No chat has listed your collections yet."
                : "Mock collections: their links don't go anywhere."}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={real.state.status === "loading"}
              onClick={() => void real.load()}
            >
              {real.state.status === "loading"
                ? "Loading…"
                : "Use real collections"}
            </Button>
          </>
        )}
      </div>
      <div className="max-w-xl">
        <ToolCallLine
          key={real.state.status}
          call={{
            id: "view-collections",
            tool: "viewCollections",
            state: "done",
            input: {},
            output: { collections },
          }}
          defaultOpen
        />
      </div>
    </div>
  );
}
