import { eq, sql } from "drizzle-orm";
import { db, type DbTransaction } from "~/db/client";
import {
  collectionItemsTable,
  collectionsTable,
  itemsTable,
  user,
  userCollectionsTable,
} from "~/db/schema";
import { env } from "~/lib/env";
import { vectorIndexService } from "~/services/search/vector-index.service";
import {
  CLASSICS_LINKS,
  CLASSICS_TITLE,
  PICKS_LINKS,
  PICKS_TITLE,
  WELCOME_LINKS,
  WELCOME_TITLE,
  type SeedLink,
} from "./seed-links";

const MINUTE = 60_000;

/**
 * What a template chat's metadata carries about the collection it builds:
 * the collection, its sub-collections (each with the URLs filed in it), and
 * the links themselves. Ids are the template's; each copy gets new ones.
 */
type TemplateCollection = {
  id: string;
  title: string;
  subs: { id: string; title: string; items: string[] }[];
  items: { url: string; title: string; tldr: string; tags: string[] }[];
};

export type SeedSummary = {
  welcomeId: string;
  picksId: string | null;
  chats: number;
};

/**
 * Saves `links` into a collection, newest first from `newest` back. Returns
 * the new item ids.
 */
async function addLinks(
  tx: DbTransaction,
  collectionId: string,
  creatorId: string,
  links: SeedLink[],
  newest: number,
): Promise<string[]> {
  const rows = await tx
    .insert(itemsTable)
    .values(
      links.map((link, i) => {
        const at = new Date(newest - i * MINUTE);
        return { ...link, creatorId, createdAt: at, updatedAt: at };
      }),
    )
    .returning({ id: itemsTable.id });
  await tx
    .insert(collectionItemsTable)
    .values(rows.map(({ id }) => ({ collectionId, itemId: id })));
  return rows.map(({ id }) => id);
}

/**
 * Recreates a template chat's collection for `userId`; returns old → new
 * collection ids and the new item ids.
 */
async function copyTemplateCollection(
  tx: DbTransaction,
  userId: string,
  template: TemplateCollection,
) {
  const [root] = await tx
    .insert(collectionsTable)
    .values({ title: template.title })
    .returning({ id: collectionsTable.id });
  await tx
    .insert(userCollectionsTable)
    .values({ userId, collectionId: root!.id, role: "owner" });
  const ids: Record<string, string> = { [template.id]: root!.id };
  const itemIds: string[] = [];

  // Saved a day ago, before the chat that "found" them.
  const at = new Date(Date.now() - 24 * 60 * MINUTE);
  for (const sub of template.subs) {
    const [child] = await tx
      .insert(collectionsTable)
      .values({ title: sub.title, parentId: root!.id })
      .returning({ id: collectionsTable.id });
    ids[sub.id] = child!.id;
    const links = template.items.filter((it) => sub.items.includes(it.url));
    if (links.length === 0) continue;
    const rows = await tx
      .insert(itemsTable)
      .values(
        links.map((it) => ({
          url: it.url,
          title: it.title,
          tldr: it.tldr,
          tags: it.tags,
          favicon: `https://www.google.com/s2/favicons?sz=64&domain=${new URL(it.url).hostname}`,
          creatorId: userId,
          createdAt: at,
          updatedAt: at,
        })),
      )
      .returning({ id: itemsTable.id });
    await tx
      .insert(collectionItemsTable)
      .values(rows.map(({ id }) => ({ collectionId: child!.id, itemId: id })));
    itemIds.push(...rows.map(({ id }) => id));
  }
  return { rootId: root!.id, ids, itemIds };
}

/**
 * Copies each of the Dex user's template chats (threads whose metadata has
 * `dexTemplate: true`) to `userId`, shifted so the last message is half an
 * hour old. A template that built a collection gets its own copy of it, and
 * the copied tool calls point at the new ids. Chats can't be shared, so
 * each account gets its own.
 */
async function copyTemplateChats(
  tx: DbTransaction,
  userId: string,
  dexId: string,
  itemIds: string[],
) {
  const templates = await tx.execute<{
    id: string;
    metadata: { collection?: TemplateCollection } | null;
    shift: number | null;
  }>(sql`
    select t.id, t.metadata,
      extract(epoch from (now() - interval '30 minutes') - max(m."createdAtZ"))::float8 as shift
    from mastra_threads t join mastra_messages m on m.thread_id = t.id
    where t."resourceId" = ${dexId} and t.metadata->>'dexTemplate' = 'true'
    group by t.id`);

  let chats = 0;
  for (const tpl of templates) {
    if (tpl.shift === null) continue;
    const copy = tpl.metadata?.collection
      ? await copyTemplateCollection(tx, userId, tpl.metadata.collection)
      : null;
    if (copy) itemIds.push(...copy.itemIds);
    const threadId = crypto.randomUUID();
    const shift = sql`make_interval(secs => ${tpl.shift})`;
    const metadata = JSON.stringify({
      seededFrom: tpl.id,
      ...(copy && { collectionId: copy.rootId }),
    });

    await tx.execute(sql`
      insert into mastra_threads (id, "resourceId", title, metadata, "createdAt", "updatedAt", "createdAtZ", "updatedAtZ")
      select ${threadId}, ${userId}, title, ${metadata}::jsonb,
        "createdAt" + ${shift}, "updatedAt" + ${shift}, "createdAtZ" + ${shift}, "updatedAtZ" + ${shift}
      from mastra_threads where id = ${tpl.id}`);
    await tx.execute(sql`
      insert into mastra_messages (id, thread_id, content, role, type, "createdAt", "createdAtZ", "resourceId")
      select gen_random_uuid()::text, ${threadId}, content, role, type,
        "createdAt" + ${shift}, "createdAtZ" + ${shift}, ${userId}
      from mastra_messages where thread_id = ${tpl.id}`);
    for (const [from, to] of Object.entries(copy?.ids ?? {})) {
      await tx.execute(sql`
        update mastra_messages set content = replace(content, ${from}, ${to})
        where thread_id = ${threadId}`);
    }
    chats++;
  }
  return chats;
}

/** The Dex user, unless `email` is unset, unknown or `userId`'s own. */
async function findDexUser(
  tx: DbTransaction,
  userId: string,
  email: string | undefined,
) {
  if (!email) return null;
  const [dex] = await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));
  return dex && dex.id !== userId ? dex.id : null;
}

/**
 * Embeds seeded items for semantic search, one at a time so a sign-up doesn't
 * load the CPU with a burst of embeddings. Runs after the seed commits:
 * indexing reads the items outside the seed's transaction. Failures are
 * logged by `indexItem` and leave the item for the backfill script.
 */
async function indexSeededItems(itemIds: string[]) {
  for (const itemId of itemIds) {
    await vectorIndexService.indexItem(itemId);
  }
}

/**
 * Gives a new account its starting content, all in one transaction:
 *   - "Welcome to Dex", with an "Internet classics" sub-collection.
 *   - "Dex Picks", owned by the Dex user and shared with the account.
 *   - A copy of each of the Dex user's template chats.
 * The last two need the Dex user (DEX_USER_EMAIL unless `dexEmail` is
 * given) and are skipped without one. Once committed, the seeded links are
 * indexed for semantic search in the background, like any saved link.
 */
export async function seedNewUser(
  userId: string,
  { dexEmail = env.DEX_USER_EMAIL }: { dexEmail?: string } = {},
): Promise<SeedSummary> {
  const itemIds: string[] = [];
  const summary = await seed(userId, dexEmail, itemIds);
  void indexSeededItems(itemIds);
  return summary;
}

function seed(
  userId: string,
  dexEmail: string | undefined,
  itemIds: string[],
): Promise<SeedSummary> {
  return db.transaction(async (tx) => {
    // Everything is dated a minute or more before now, so anything the
    // account saves itself is newer than the seed.
    const now = Date.now() - MINUTE;

    const [welcome] = await tx
      .insert(collectionsTable)
      .values({ title: WELCOME_TITLE })
      .returning({ id: collectionsTable.id });
    const [classics] = await tx
      .insert(collectionsTable)
      .values({ title: CLASSICS_TITLE, parentId: welcome!.id })
      .returning({ id: collectionsTable.id });
    await tx
      .insert(userCollectionsTable)
      .values({ userId, collectionId: welcome!.id, role: "owner" });
    itemIds.push(
      ...(await addLinks(tx, welcome!.id, userId, WELCOME_LINKS, now)),
      ...(await addLinks(
        tx,
        classics!.id,
        userId,
        CLASSICS_LINKS,
        now - WELCOME_LINKS.length * MINUTE,
      )),
    );

    const dexId = await findDexUser(tx, userId, dexEmail);
    if (!dexId) return { welcomeId: welcome!.id, picksId: null, chats: 0 };

    const [picks] = await tx
      .insert(collectionsTable)
      .values({ title: PICKS_TITLE })
      .returning({ id: collectionsTable.id });
    await tx.insert(userCollectionsTable).values([
      { userId: dexId, collectionId: picks!.id, role: "owner" },
      { userId, collectionId: picks!.id, role: "member" },
    ]);
    itemIds.push(
      ...(await addLinks(
        tx,
        picks!.id,
        dexId,
        PICKS_LINKS,
        now - (WELCOME_LINKS.length + CLASSICS_LINKS.length) * MINUTE,
      )),
    );

    const chats = await copyTemplateChats(tx, userId, dexId, itemIds);
    return { welcomeId: welcome!.id, picksId: picks!.id, chats };
  });
}
