import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "~/db/client";
import { collectionsTable, user, userCollectionsTable } from "~/db/schema";
import { WELCOME_TITLE } from "./seed-links";

/** The getting-started checklist's tasks, in order. */
export const CHECKLIST_TASKS = [
  "ask",
  "save",
  "extension",
  "agent",
  "key",
] as const;
export type ChecklistTask = (typeof CHECKLIST_TASKS)[number];

/**
 * Where a new account is with onboarding: whether to show the tour and the
 * checklist, the seeded collection and chat the tour points at, and which
 * checklist tasks are done: `tasks` from the account's data, `ticked` by hand.
 */
export async function getOnboarding(userId: string) {
  const [row] = await db
    .select({
      tourDoneAt: user.tourDoneAt,
      checklistHiddenAt: user.checklistHiddenAt,
      checklistTicked: user.checklistTicked,
    })
    .from(user)
    .where(eq(user.id, userId));

  const [welcome] = await db
    .select({ id: collectionsTable.id })
    .from(userCollectionsTable)
    .innerJoin(
      collectionsTable,
      eq(collectionsTable.id, userCollectionsTable.collectionId),
    )
    .where(
      and(
        eq(userCollectionsTable.userId, userId),
        eq(userCollectionsTable.role, "owner"),
        eq(collectionsTable.title, WELCOME_TITLE),
        isNull(collectionsTable.parentId),
      ),
    )
    .limit(1);

  // Seeded items are dated before the account was made, so "your own link"
  // is any item created after it. Seeded chats carry `seededFrom`.
  const [done] = await db.execute<{
    seeded_chat: string | null;
    ask: boolean;
    save: boolean;
    agent: boolean;
    key: boolean;
  }>(sql`
    select
      (select id from mastra_threads
        where "resourceId" = ${userId} and metadata ? 'seededFrom'
        order by "createdAt" limit 1) as seeded_chat,
      exists (select 1 from mastra_threads
        where "resourceId" = ${userId}
          and not coalesce(metadata ? 'seededFrom', false)) as ask,
      exists (select 1 from items i join "user" u on u.id = i.creator_id
        where u.id = ${userId} and i.created_at > u.created_at) as save,
      exists (select 1 from apikey where reference_id = ${userId}) as agent,
      exists (select 1 from ai_provider_keys where user_id = ${userId}) as key`);

  return {
    showTour: !row?.tourDoneAt,
    showChecklist: !row?.checklistHiddenAt,
    welcomeCollectionId: welcome?.id ?? null,
    seededChatId: done?.seeded_chat ?? null,
    tasks: {
      ask: done?.ask ?? false,
      save: done?.save ?? false,
      // Nothing to read this from yet; the user ticks it.
      extension: false,
      agent: done?.agent ?? false,
      key: done?.key ?? false,
    } satisfies Record<ChecklistTask, boolean>,
    ticked: (row?.checklistTicked ?? []).filter((t): t is ChecklistTask =>
      (CHECKLIST_TASKS as readonly string[]).includes(t),
    ),
  };
}

/** Marks the tour finished (or closed): it doesn't start again. */
export async function finishTour(userId: string) {
  await db
    .update(user)
    .set({ tourDoneAt: new Date() })
    .where(and(eq(user.id, userId), isNull(user.tourDoneAt)));
}

/** Hides or brings back the getting-started checklist. */
export async function setChecklistHidden(userId: string, hidden: boolean) {
  await db
    .update(user)
    .set({ checklistHiddenAt: hidden ? new Date() : null })
    .where(eq(user.id, userId));
}

/** Ticks a checklist task off by hand, or unticks it. */
export async function setTaskTicked(
  userId: string,
  task: ChecklistTask,
  ticked: boolean,
) {
  await db
    .update(user)
    .set({
      checklistTicked: ticked
        ? sql`array_append(array_remove(${user.checklistTicked}, ${task}), ${task})`
        : sql`array_remove(${user.checklistTicked}, ${task})`,
    })
    .where(eq(user.id, userId));
}
