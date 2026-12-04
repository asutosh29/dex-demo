import type {
  ToolCall,
  ToolCollection,
  ToolItem,
  WebResult,
} from "~/components/chat/tool-ui/tools";

/* Mock data for the /ui review page, shaped like the real tool outputs. */

export const COLLECTIONS: ToolCollection[] = [
  { id: "c-agentic", title: "Agentic AI", parentId: null },
  {
    id: "c-fw",
    title: "Frameworks, Evals & Production",
    parentId: "c-agentic",
  },
  {
    id: "c-plan",
    title: "5. Planning, Reasoning & Multi-Agent",
    parentId: "c-agentic",
  },
  { id: "c-rag", title: "RAG & Memory", parentId: "c-agentic" },
  {
    id: "c-tools",
    title: "3. Tool Use & Function Calling",
    parentId: "c-agentic",
  },
  { id: "c-research", title: "Research", parentId: null },
  { id: "c-new", title: "new collection", parentId: null },
];

export const COLLECTION_TITLES = Object.fromEntries(
  COLLECTIONS.map((c) => [c.id, c.title]),
);

const at = (id: string, name: string) => ({
  id,
  name,
  parent: { id: "c-agentic", name: "Agentic AI" },
});

export const ITEMS: ToolItem[] = [
  {
    id: "i1",
    title: "AI Agent Frameworks Compared: LangGraph, CrewAI, AutoGen",
    url: "https://www.mehulprajapati.com/ai-agent-frameworks",
    tldr: "AI agent frameworks let you build LLM applications that plan, use tools and coordinate. This compares LangGraph, CrewAI and AutoGen on control, state and production readiness.",
    tags: [
      "ai agents",
      "frameworks",
      "langgraph",
      "crewai",
      "autogen",
      "multi-agent",
    ],
    placements: [at("c-fw", "Frameworks, Evals & Production")],
  },
  {
    id: "i2",
    title: "What is the Model Context Protocol (MCP)?",
    url: "https://modelcontextprotocol.io/introduction",
    tldr: "MCP is an open protocol that standardises how applications provide context and tools to LLMs.",
    tags: ["mcp", "tool calling", "protocol"],
    placements: [at("c-tools", "3. Tool Use & Function Calling")],
  },
  {
    id: "i3",
    title: "Function Calling: Give LLMs the Power to Act",
    url: "https://www.codecademy.com/article/function-calling",
    tldr: "How function calling lets a model pick a tool, fill its arguments, and hand control back to your code.",
    tags: ["function calling", "tools"],
    placements: [at("c-tools", "3. Tool Use & Function Calling")],
  },
  {
    id: "i4",
    title: "Demystifying evals for AI agents",
    url: "https://www.anthropic.com/engineering/demystifying-evals",
    tldr: "A practical guide to building evals for agents: graders, transcripts and what to measure.",
    tags: ["evals", "agents"],
    placements: [at("c-fw", "Frameworks, Evals & Production")],
  },
  {
    id: "i5",
    title: "LangGraph overview - Docs by LangChain",
    url: "https://langchain-ai.github.io/langgraph/",
    tldr: "LangGraph is a low-level orchestration framework for building stateful, long-running agents.",
    tags: ["langgraph", "orchestration"],
    placements: [at("c-fw", "Frameworks, Evals & Production")],
  },
  {
    id: "i6",
    title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP",
    url: "https://arxiv.org/abs/2005.11401",
    tldr: "The original RAG paper: combine a retriever with a generator so the model can cite external knowledge.",
    tags: ["rag", "retrieval", "paper"],
    placements: [at("c-rag", "RAG & Memory")],
  },
];

const WEB: WebResult[] = [
  {
    title: "Building effective agents",
    url: "https://www.anthropic.com/engineering/building-effective-agents",
    content: "Patterns for agentic systems…",
    publishedDate: "Dec 19",
  },
  {
    title: "Agents | OpenAI Platform",
    url: "https://platform.openai.com/docs/guides/agents",
    content: "Learn how to build agents…",
  },
  {
    title: "The rise of the agent harness",
    url: "https://blog.langchain.com/agent-harness",
    content: "Why the harness matters…",
    publishedDate: "Nov 02",
  },
];

let n = 0;
const id = () => `call-${++n}`;

/** One finished call of every tool, for the "every tool" section. */
export const EVERY_TOOL: ToolCall[] = [
  {
    id: id(),
    tool: "searchItems",
    state: "done",
    input: { query: "agent frameworks" },
    output: { items: [ITEMS[0], ITEMS[4], ITEMS[3]] },
  },
  {
    id: id(),
    tool: "getCollectionItems",
    state: "done",
    input: { collectionId: "c-tools", limit: 10 },
    output: { items: [ITEMS[1], ITEMS[2]] },
  },
  {
    id: id(),
    tool: "getItemsById",
    state: "done",
    input: { itemIds: ["i1", "i6"] },
    output: { items: [ITEMS[0], ITEMS[5]] },
  },
  {
    id: id(),
    tool: "viewCollections",
    state: "done",
    input: {},
    output: { collections: COLLECTIONS },
  },
  {
    id: id(),
    tool: "addItemToCollection",
    state: "done",
    input: { collectionId: "c-fw", url: ITEMS[0]!.url },
    output: { success: true, alreadyExisted: false, item: ITEMS[0] },
  },
  {
    id: id(),
    tool: "addItemToCollection",
    state: "done",
    input: { collectionId: "c-tools", url: ITEMS[1]!.url },
    output: { success: true, alreadyExisted: true, item: ITEMS[1] },
  },
  {
    id: id(),
    tool: "createCollection",
    state: "done",
    input: { title: "Drafts", parentId: "c-research" },
    output: { collection: { id: "c-drafts", title: "Drafts" } },
  },
  {
    id: id(),
    tool: "webSearch",
    state: "done",
    input: { query: "how to build ai agents" },
    output: WEB,
  },
  {
    id: id(),
    tool: "webFetch",
    state: "done",
    input: { urls: [WEB[0]!.url] },
    output: [
      {
        url: WEB[0]!.url,
        rawContent:
          "Building effective agents\n\nOver the past year, we've worked with dozens of teams building LLM agents across industries. Consistently, the most successful implementations weren't using complex frameworks or specialized libraries. Instead, they were building with simple, composable patterns.",
      },
    ],
  },
  {
    id: id(),
    tool: "testEcho",
    state: "done",
    input: { message: "Hi there just testing" },
    output: {
      echoedMessage: "Hi there just testing",
      timestamp: "2026-12-04T14:32:08.000Z",
      serverName: "dex-agent-server",
    },
  },
  {
    id: id(),
    tool: "getWeather",
    state: "done",
    input: { city: "Paris", units: "metric" },
    output: { city: "Paris", tempC: 18, conditions: "cloudy" },
  },
];

/** The four states, shown on one tool. */
export const STATES: ToolCall[] = [
  {
    id: id(),
    tool: "searchItems",
    state: "running",
    input: { query: "agent frameworks" },
  },
  { ...EVERY_TOOL[0]!, id: id() },
  {
    id: id(),
    tool: "searchItems",
    state: "interrupted",
    input: { query: "agent frameworks" },
  },
  {
    id: id(),
    tool: "searchItems",
    state: "error",
    input: { query: "agent frameworks" },
    error: "The search service didn't respond.",
  },
];

/** A save of `url` into Frameworks, as the grouping simulation streams it. */
export function addCall(i: number): ToolCall {
  const item = ITEMS[i % ITEMS.length]!;
  return {
    id: `sim-add-${i}`,
    tool: "addItemToCollection",
    state: "done",
    input: { collectionId: "c-fw", url: item.url },
    output: {
      success: true,
      alreadyExisted: false,
      item: {
        ...item,
        placements: [at("c-fw", "Frameworks, Evals & Production")],
      },
    },
  };
}

export const ERRORS = [
  {
    title: "Rate limit reached",
    description:
      "You've sent too many messages in a short time. Wait a moment, then try again.",
  },
  {
    title: "Your Groq key was rejected",
    description:
      "The provider said the key is invalid or revoked. Update it in Settings → Model keys.",
    settingsLink: true,
  },
  {
    title: "Free messages used up",
    description:
      "You've used today's free messages. Add your own model key to keep chatting.",
    settingsLink: true,
  },
  {
    title: "Something went wrong",
    description: "The model returned an empty response. Please try again.",
  },
  {
    title: "Network error",
    description:
      "Couldn't reach the server. Check your connection and try again.",
  },
];
