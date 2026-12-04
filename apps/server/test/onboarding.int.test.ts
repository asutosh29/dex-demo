import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "~/app";
import { db } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
  userCollectionsTable,
} from "~/db/schema";
import { mastra } from "~/mastra/index";
import { seedNewUser } from "~/services/onboarding/seed.service";
import { createSignedInUser } from "./helpers/auth";
import { trpcMutation, trpcQuery } from "./helpers/trpc";

type Onboarding = {
  showTour: boolean;
  showChecklist: boolean;
  welcomeCollectionId: string | null;
  seededChatId: string | null;
  tasks: Record<"ask" | "save" | "extension" | "agent" | "key", boolean>;
  ticked: string[];
};

async function memory() {
  const m = await mastra.getAgent("dexAgent").getMemory();
  if (!m) throw new Error("Dex agent has no memory");
  return m;
}

/** Collection titles the user can see at the top level, with their roles. */
async function topLevel(userId: string) {
  return db
    .select({
      id: collectionsTable.id,
      title: collectionsTable.title,
      role: userCollectionsTable.role,
    })
    .from(userCollectionsTable)
    .innerJoin(
      collectionsTable,
      eq(collectionsTable.id, userCollectionsTable.collectionId),
    )
    .where(eq(userCollectionsTable.userId, userId));
}

async function itemCount(collectionId: string) {
  const rows = await db
    .select({ id: collectionItemsTable.itemId })
    .from(collectionItemsTable)
    .where(eq(collectionItemsTable.collectionId, collectionId));
  return rows.length;
}

/**
 * A Dex template chat that "built" a collection with one sub-collection,
 * and whose tool call mentions the template collection's id.
 */
async function createTemplateChat(dexId: string) {
  const mem = await memory();
  const threadId = randomUUID();
  const rootId = randomUUID();
  const subId = randomUUID();
  await mem.saveThread({
    thread: {
      id: threadId,
      resourceId: dexId,
      title: "Template research",
      createdAt: new Date(),
      updatedAt: new Date(),
      metadata: {
        dexTemplate: true,
        collection: {
          id: rootId,
          title: "Agentic AI",
          subs: [{ id: subId, title: "Reading", items: ["https://a.test/1"] }],
          items: [
            { url: "https://a.test/1", title: "One", tldr: "First.", tags: [] },
          ],
        },
      },
    },
  });
  await mem.saveMessages({
    messages: [
      {
        id: randomUUID(),
        threadId,
        resourceId: dexId,
        role: "assistant" as const,
        createdAt: new Date(),
        content: {
          format: 2 as const,
          parts: [{ type: "text" as const, text: `Saved to ${subId}.` }],
        },
      },
    ],
  });
  return { threadId, rootId, subId };
}

describe("new-user onboarding", () => {
  it("seeds Welcome to Dex without a Dex user, and starts with the tour", async () => {
    const app = await createApp();
    const { user, headers } = await createSignedInUser();

    const summary = await seedNewUser(user.id, { dexEmail: undefined });
    expect(summary).toMatchObject({ picksId: null, chats: 0 });

    const top = await topLevel(user.id);
    expect(top).toEqual([
      { id: summary.welcomeId, title: "Welcome to Dex", role: "owner" },
    ]);
    expect(await itemCount(summary.welcomeId)).toBe(4);
    const [classics] = await db
      .select({ id: collectionsTable.id, title: collectionsTable.title })
      .from(collectionsTable)
      .where(eq(collectionsTable.parentId, summary.welcomeId));
    expect(classics?.title).toBe("Internet classics");
    expect(await itemCount(classics!.id)).toBe(3);

    const state = await trpcQuery<Onboarding>(app, headers, "onboarding.get");
    expect(state).toEqual({
      showTour: true,
      showChecklist: true,
      welcomeCollectionId: summary.welcomeId,
      seededChatId: null,
      tasks: {
        ask: false,
        save: false,
        extension: false,
        agent: false,
        key: false,
      },
      ticked: [],
    });
  });

  it("shares Dex Picks and copies the template chats with their collection", async () => {
    const app = await createApp();
    const dex = await createSignedInUser({
      email: `dex-${randomUUID()}@test.dev`,
    });
    const template = await createTemplateChat(dex.user.id);
    const { user, headers } = await createSignedInUser();

    const summary = await seedNewUser(user.id, { dexEmail: dex.user.email });
    expect(summary.chats).toBe(1);

    // Dex owns Dex Picks; the new user is a member with 4 links.
    const picks = (await topLevel(user.id)).find(
      (c) => c.title === "Dex Picks",
    );
    expect(picks).toMatchObject({ id: summary.picksId, role: "member" });
    expect(
      (await topLevel(dex.user.id)).find((c) => c.id === summary.picksId)?.role,
    ).toBe("owner");
    expect(await itemCount(summary.picksId!)).toBe(4);

    // The chat's collection is the user's own copy, with new ids.
    const agentic = (await topLevel(user.id)).find(
      (c) => c.title === "Agentic AI",
    );
    expect(agentic).toMatchObject({ role: "owner" });
    expect(agentic!.id).not.toBe(template.rootId);
    const [sub] = await db
      .select({ id: collectionsTable.id })
      .from(collectionsTable)
      .where(eq(collectionsTable.parentId, agentic!.id));
    expect(await itemCount(sub!.id)).toBe(1);

    // The copied chat belongs to the user and points at the new ids.
    const state = await trpcQuery<Onboarding>(app, headers, "onboarding.get");
    expect(state.seededChatId).toBeTruthy();
    const mem = await memory();
    const thread = await mem.getThreadById({ threadId: state.seededChatId! });
    expect(thread).toMatchObject({
      resourceId: user.id,
      title: "Template research",
      metadata: { seededFrom: template.threadId, collectionId: agentic!.id },
    });
    const { messages } = await mem.recall({
      threadId: state.seededChatId!,
      perPage: false,
    });
    const text = JSON.stringify(messages);
    expect(text).toContain(`Saved to ${sub!.id}.`);
    expect(text).not.toContain(template.subId);

    // The seeded chat doesn't count as asking Dex a question.
    expect(state.tasks.ask).toBe(false);
  });

  it("ticks tasks from the account's own data, not the seed", async () => {
    const app = await createApp();
    const { user, headers } = await createSignedInUser();
    await seedNewUser(user.id, { dexEmail: undefined });

    // A link the user saves (after sign-up) and a chat they start.
    const [item] = await db
      .insert(itemsTable)
      .values({
        url: "https://b.test",
        title: "B",
        tldr: "B.",
        creatorId: user.id,
      })
      .returning({ id: itemsTable.id });
    expect(item).toBeTruthy();
    await (
      await memory()
    ).saveThread({
      thread: {
        id: randomUUID(),
        resourceId: user.id,
        title: "My question",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    const state = await trpcQuery<Onboarding>(app, headers, "onboarding.get");
    expect(state.tasks).toEqual({
      ask: true,
      save: true,
      extension: false,
      agent: false,
      key: false,
    });
  });

  it("remembers a finished tour and a hidden checklist", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();

    await trpcMutation(app, headers, "onboarding.finishTour", undefined);
    await trpcMutation(app, headers, "onboarding.setChecklistHidden", {
      hidden: true,
    });
    expect(
      await trpcQuery<Onboarding>(app, headers, "onboarding.get"),
    ).toMatchObject({
      showTour: false,
      showChecklist: false,
    });

    await trpcMutation(app, headers, "onboarding.setChecklistHidden", {
      hidden: false,
    });
    expect(
      (await trpcQuery<Onboarding>(app, headers, "onboarding.get"))
        .showChecklist,
    ).toBe(true);
  });

  it("keeps tasks ticked by hand, once each, until unticked", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();
    const tick = (task: string, ticked: boolean) =>
      trpcMutation(app, headers, "onboarding.setTaskTicked", { task, ticked });

    await tick("extension", true);
    await tick("extension", true);
    await tick("agent", true);
    const ticked = async () =>
      (await trpcQuery<Onboarding>(app, headers, "onboarding.get")).ticked;
    expect(await ticked()).toEqual(["extension", "agent"]);

    await tick("extension", false);
    expect(await ticked()).toEqual(["agent"]);
  });

  it("leaves other accounts' collections alone", async () => {
    const { user: a } = await createSignedInUser();
    const { user: b } = await createSignedInUser();
    const seeded = await seedNewUser(a.id, { dexEmail: undefined });
    const ids = (await topLevel(b.id)).map((c) => c.id);
    expect(ids).not.toContain(seeded.welcomeId);
    const shared = await db
      .select()
      .from(userCollectionsTable)
      .where(
        and(
          inArray(userCollectionsTable.collectionId, [seeded.welcomeId]),
          eq(userCollectionsTable.userId, b.id),
        ),
      );
    expect(shared).toEqual([]);
  });
});
