import { RequestContext } from "@mastra/core/request-context";
import { makeCoreTool, type ToolOptions } from "@mastra/core/utils";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import { createGroq } from "@ai-sdk/groq";
import { asSchema } from "ai";
import { describe, expect, it } from "vitest";
import { webFetch } from "~/mastra/tools/web-fetch-tool";
import { webSearch } from "~/mastra/tools/web-search-tool";
import { agentService } from "~/services/agent.service";

/*
 * Mastra rewrites a tool's input schema for the model it runs on. For Groq
 * (and OpenAI-style model IDs) its OpenAI compat layer turns `.optional()`
 * fields into required, nullable ones; Groq then checks every tool call
 * against that schema server-side and fails the whole run when the model
 * leaves an optional field out. Each tool here must accept, for a Groq
 * model, a call that omits its optional params and one that passes null.
 */

// Building the model makes no request; the key is never used. The provider
// SDK's model spec version differs from the one Mastra's types name.
const groqModel = createGroq({ apiKey: "gsk_test" })(
  "openai/gpt-oss-20b",
) as unknown as ToolOptions["model"];

const ID = "00000000-0000-4000-8000-000000000000";

/** Each agent tool's required args, and the optional args it takes. */
const CALLS: Record<string, { required: object; optional: string[] }> = {
  viewCollections: { required: {}, optional: [] },
  getCollectionItems: {
    required: { collectionId: ID },
    optional: ["limit", "cursor"],
  },
  searchItems: { required: { query: "rowing" }, optional: ["limit", "cursor"] },
  createCollection: { required: { title: "Reading" }, optional: ["parentId"] },
  addItemToCollection: {
    required: { collectionId: ID, url: "https://example.com" },
    optional: [],
  },
  getItemsById: { required: { itemIds: [ID] }, optional: [] },
  webSearch: { required: { query: "rowing" }, optional: [] },
  webFetch: { required: { urls: ["https://example.com"] }, optional: [] },
};

const { testEcho: _echo, ...dexTools } = agentService.getTools();
const tools = { ...dexTools, webSearch, webFetch };

/** The tool as Mastra hands it to the AI SDK for a Groq model. */
function builtForGroq(name: string, tool: (typeof tools)[keyof typeof tools]) {
  const built = makeCoreTool(tool, {
    name,
    model: groqModel,
    requestContext: new RequestContext(),
  });
  return asSchema(built.parameters as Parameters<typeof asSchema>[0]);
}

/** Checks `args` the way Groq does: against the JSON schema it was sent. */
const groqAccepts = (schema: object, args: unknown) =>
  new AjvJsonSchemaValidator().getValidator(schema)(args);

describe("agent tool schemas for a Groq model", () => {
  it("covers every agent tool", () => {
    expect(Object.keys(tools).sort()).toEqual(Object.keys(CALLS).sort());
  });

  for (const [name, tool] of Object.entries(tools)) {
    const { required, optional } = CALLS[name];
    const withNulls = {
      ...required,
      ...Object.fromEntries(optional.map((key) => [key, null])),
    };

    it(`${name}: Groq accepts a call that omits optional params`, () => {
      const { jsonSchema } = builtForGroq(name, tool);
      expect(groqAccepts(jsonSchema, required).errorMessage).toBeUndefined();
    });

    it(`${name}: Groq and the tool accept null for optional params`, async () => {
      const { jsonSchema, validate } = builtForGroq(name, tool);
      expect(groqAccepts(jsonSchema, withNulls).errorMessage).toBeUndefined();
      expect(await validate?.(withNulls)).toMatchObject({ success: true });
    });
  }
});
