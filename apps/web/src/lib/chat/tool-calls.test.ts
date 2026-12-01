import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import {
  DENIED_REASON,
  GENERIC_TOOL_REASON,
  INVALID_INPUT_REASON,
  segmentParts,
  toolErrorReason,
  toToolCall,
  type ToolPart,
} from "./tool-calls";

type Part = UIMessage["parts"][number];

const tool = (
  name: string,
  id: string,
  extra: Record<string, unknown> = { state: "input-available", input: {} },
) => ({ type: `tool-${name}`, toolCallId: id, ...extra }) as ToolPart;

const text = (t: string) => ({ type: "text", text: t }) as Part;

describe("toToolCall", () => {
  it("maps a finished call to done with its tool name, input and output", () => {
    const part = tool("searchItems", "c1", {
      state: "output-available",
      input: { query: "agents" },
      output: { items: [] },
    });
    expect(toToolCall(part, true)).toEqual({
      id: "c1",
      tool: "searchItems",
      state: "done",
      input: { query: "agents" },
      output: { items: [] },
    });
  });

  it("a call still waiting is running while its message is live", () => {
    expect(toToolCall(tool("webFetch", "c1"), true).state).toBe("running");
    expect(
      toToolCall(tool("webFetch", "c1", { state: "input-streaming" }), true)
        .state,
    ).toBe("running");
  });

  it("a call still waiting in a stopped or ended message is interrupted", () => {
    expect(toToolCall(tool("webFetch", "c1"), false).state).toBe("interrupted");
  });

  it("a finished call stays finished when the message stops", () => {
    const part = tool("webSearch", "c1", {
      state: "output-available",
      input: { query: "x" },
      output: [],
    });
    expect(toToolCall(part, false).state).toBe("done");
  });

  it("drops partial input that isn't an object yet", () => {
    const part = tool("webSearch", "c1", {
      state: "input-streaming",
      input: undefined,
    });
    expect(toToolCall(part, true).input).toBeUndefined();
  });

  it("names dynamic tools by their toolName", () => {
    const part = {
      type: "dynamic-tool",
      toolName: "mcpThing",
      toolCallId: "c1",
      state: "input-available",
      input: {},
    } as ToolPart;
    expect(toToolCall(part, true).tool).toBe("mcpThing");
  });

  it("a thrown error shows a plain reason, never the raw text", () => {
    const part = tool("webSearch", "c1", {
      state: "output-error",
      input: { query: "x" },
      errorText: "TypeError: fetch failed\n    at tavily (index.js:1:1)",
    });
    const call = toToolCall(part, true);
    expect(call).toMatchObject({ state: "error", error: GENERIC_TOOL_REASON });
    expect(call.output).toBeUndefined();
  });

  it("a thrown error body with a known code gets that code's reason", () => {
    const part = tool("webSearch", "c1", {
      state: "output-error",
      input: {},
      errorText: JSON.stringify({
        error: { code: "FREE_WEB_CALLS_EXHAUSTED", message: "Do not call…" },
      }),
    });
    expect(toToolCall(part, true).error).toBe(
      "The free web searches are used up.",
    );
  });

  it("a returned error result is failed, not done", () => {
    const part = tool("getCollectionItems", "c1", {
      state: "output-available",
      input: { collectionId: "col-1" },
      output: {
        error: {
          code: "COLLECTION_NOT_FOUND",
          message:
            "No collection col-1 you can access. Call view_collections to list yours.",
        },
      },
    });
    const call = toToolCall(part, true);
    expect(call.state).toBe("error");
    expect(call.error).not.toContain("view_collections");
    expect(call.output).toBeUndefined();
  });

  it("a denied call is failed", () => {
    const part = tool("createCollection", "c1", {
      state: "output-denied",
      input: { title: "x" },
    });
    expect(toToolCall(part, true)).toMatchObject({
      state: "error",
      error: DENIED_REASON,
    });
  });
});

describe("toolErrorReason", () => {
  it("is null for ordinary outputs", () => {
    expect(toolErrorReason({ items: [] })).toBeNull();
    expect(toolErrorReason([{ url: "x" }])).toBeNull();
    expect(toolErrorReason(undefined)).toBeNull();
    expect(toolErrorReason("error")).toBeNull();
  });

  it("maps known codes and falls back for unknown ones", () => {
    expect(
      toolErrorReason({ error: { code: "NESTING_TOO_DEEP", message: "…" } }),
    ).toBe("Collections can only be nested one level deep.");
    expect(
      toolErrorReason({
        error: { code: "INTERNAL_SERVER_ERROR", message: "Something…" },
      }),
    ).toBe(GENERIC_TOOL_REASON);
  });

  it("reads Mastra's validation failure as invalid input", () => {
    expect(
      toolErrorReason({ error: true, message: "Tool validation failed…" }),
    ).toBe(INVALID_INPUT_REASON);
  });
});

describe("segmentParts", () => {
  const kinds = (parts: Part[], standalone?: (p: ToolPart) => boolean) =>
    segmentParts(parts, standalone).map((s) =>
      s.kind === "tools"
        ? s.parts.map((p) => p.toolCallId)
        : (s.part as { type: string }).type,
    );

  it("back-to-back tool calls form one run", () => {
    expect(
      kinds([
        text("Let me look."),
        tool("searchItems", "a") as Part,
        tool("searchItems", "b") as Part,
        tool("webSearch", "c") as Part,
        text("Done."),
      ]),
    ).toEqual(["text", ["a", "b", "c"], "text"]);
  });

  it("text between calls starts a new run", () => {
    expect(
      kinds([
        tool("searchItems", "a") as Part,
        text("Now the web."),
        tool("searchItems", "b") as Part,
      ]),
    ).toEqual([["a"], "text", ["b"]]);
  });

  it("step boundaries, reasoning and empty text don't break a run", () => {
    expect(
      kinds([
        tool("addItemToCollection", "a") as Part,
        { type: "step-start" } as Part,
        { type: "reasoning", text: "next one" } as Part,
        text("  "),
        tool("addItemToCollection", "b") as Part,
      ]),
    ).toEqual([["a", "b"]]);
  });

  it("standalone tools render on their own and break a run", () => {
    const segments = segmentParts(
      [
        tool("searchItems", "a") as Part,
        tool("testEcho", "e") as Part,
        tool("searchItems", "b") as Part,
      ],
      (p) => p.type === "tool-testEcho",
    );
    expect(segments).toMatchObject([
      { kind: "tools", parts: [{ toolCallId: "a" }] },
      { kind: "part", index: 1, part: { toolCallId: "e" } },
      { kind: "tools", parts: [{ toolCallId: "b" }] },
    ]);
  });
});
