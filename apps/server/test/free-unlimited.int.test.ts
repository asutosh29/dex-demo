import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp, type App } from "~/app";
import { db } from "~/db/client";
import { freeUsageTable } from "~/db/schema";
import { freeAllowanceService } from "~/services/free-allowance.service";
import { createSignedInUser } from "./helpers/auth";
import { postChat, userMessage } from "./helpers/chat";
import { blockExternalFetch, scriptedModel } from "./helpers/mock-model";
import { trpcQuery } from "./helpers/trpc";

// FREE_PROMPT_LIMIT=unlimited, as the env would give it.
vi.mock("~/services/free-allowance/limits", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("~/services/free-allowance/limits")
  >()),
  freePromptLimit: () => null,
}));

const resolver = vi.hoisted(() => ({
  model: undefined as ReturnType<typeof scriptedModel> | undefined,
}));
vi.mock("~/lib/model-resolver", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/model-resolver")>()),
  resolveModel: () => {
    if (!resolver.model) throw new Error("No scripted model for this test");
    return resolver.model;
  },
}));

function sendFree(app: App, headers: Headers) {
  return postChat(app, headers, {
    messages: [userMessage("Hi!")],
    threadId: randomUUID(),
    provider: "free",
    model: "free/openai/gpt-oss-20b",
  });
}

async function usage(userId: string) {
  return db.query.freeUsageTable.findFirst({
    where: eq(freeUsageTable.userId, userId),
  });
}

describe("FREE_PROMPT_LIMIT=unlimited", () => {
  let blocked: string[];
  beforeAll(() => {
    blocked = blockExternalFetch();
  });
  afterEach(() => {
    expect(blocked).toEqual([]);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("lets a keyless user send any number of free prompts without counting them", async () => {
    const app = await createApp();
    const { user, headers } = await createSignedInUser();

    for (let i = 0; i < 6; i++) {
      resolver.model = scriptedModel([{ text: "Free reply." }]);
      const { status, body } = await sendFree(app, headers);
      expect(status).toBe(200);
      expect(body).toContain("Free reply.");
    }

    expect(await usage(user.id)).toMatchObject({ promptsUsed: 0 });
    expect(await trpcQuery(app, headers, "freeAllowance.status")).toMatchObject(
      { offered: true, promptLimit: null, promptsLeft: null },
    );
  });

  it("still counts web calls for a user outside FREE_UNLIMITED_EMAILS", async () => {
    const app = await createApp();
    const { user, headers } = await createSignedInUser();
    resolver.model = scriptedModel([{ text: "Free reply." }]);
    await sendFree(app, headers);

    expect(await freeAllowanceService.consumeWebCall(user.id)).toBe(true);
    expect(await usage(user.id)).toMatchObject({ webCallsUsed: 1 });
  });
});
