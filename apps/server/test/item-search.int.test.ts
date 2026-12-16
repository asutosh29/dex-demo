import { describe, expect, it } from "vitest";
import { createApp } from "~/app";
import { db } from "~/db/client";
import { collectionItemsTable, itemsTable } from "~/db/schema";
import { createSignedInUser } from "./helpers/auth";

type TrpcResult<T> = { result: { data: T } };
type Collection = { id: string; title: string };

async function trpcPost<T>(
  app: Awaited<ReturnType<typeof createApp>>,
  headers: Headers,
  path: string,
  body: unknown,
): Promise<T> {
  const reqHeaders = new Headers(headers);
  reqHeaders.set("Content-Type", "application/json");
  const res = await app.fetch(
    new Request(`http://localhost/api/trpc/${path}`, {
      method: "POST",
      headers: reqHeaders,
      body: JSON.stringify(body),
    }),
  );
  expect(res.status).toBe(200);
  return ((await res.json()) as TrpcResult<T>).result.data;
}

async function trpcGet<T>(
  app: Awaited<ReturnType<typeof createApp>>,
  headers: Headers,
  path: string,
  input: unknown,
): Promise<T> {
  const encoded = encodeURIComponent(JSON.stringify(input));
  const res = await app.fetch(
    new Request(`http://localhost/api/trpc/${path}?input=${encoded}`, {
      headers,
    }),
  );
  expect(res.status).toBe(200);
  return ((await res.json()) as TrpcResult<T>).result.data;
}

describe("items.search RBAC and payload shape", () => {
  it("never leaks private collection metadata, blocks unauthorized collectionId probing, and omits heavy columns", async () => {
    const app = await createApp();
    const userA = await createSignedInUser({ email: "alice@example.test" });
    const userB = await createSignedInUser({ email: "bob@example.test" });

    const aliceCol = await trpcPost<Collection>(
      app,
      userA.headers,
      "collections.create",
      { title: "Alice Design" },
    );
    const bobPrivateCol = await trpcPost<Collection>(
      app,
      userB.headers,
      "collections.create",
      { title: "Secret Acquisition Plan" },
    );

    const [item] = await db
      .insert(itemsTable)
      .values({
        url: "https://example.test/design-system",
        title: "Minimalist Grid System",
        tldr: "A clean grid layout reference.",
        tags: ["design", "grid"],
        pageContent: "x".repeat(4000),
        textEmbedding: [0.1, 0.2, 0.3],
        imageEmbedding: [0.4, 0.5, 0.6],
        creatorId: userA.user.id,
      })
      .returning();

    // Place the item in both Alice's collection and Bob's private collection.
    await db.insert(collectionItemsTable).values([
      { collectionId: aliceCol.id, itemId: item!.id, position: 0 },
      { collectionId: bobPrivateCol.id, itemId: item!.id, position: 0 },
    ]);

    // 1. Alice searching for Bob's private collection name must get zero hits.
    const secretHits = await trpcGet<Array<Record<string, unknown>>>(
      app,
      userA.headers,
      "items.search",
      { query: "Secret Acquisition" },
    );
    expect(secretHits).toEqual([]);

    // 2. Alice probing Bob's private collectionId directly must get zero hits.
    const probeHits = await trpcGet<Array<Record<string, unknown>>>(
      app,
      userA.headers,
      "items.search",
      { query: "Minimalist", collectionId: bobPrivateCol.id },
    );
    expect(probeHits).toEqual([]);

    // 3. Alice's normal search returns her collection and strips heavy columns.
    const normalHits = await trpcGet<Array<Record<string, unknown>>>(
      app,
      userA.headers,
      "items.search",
      { query: "Minimalist" },
    );
    expect(normalHits).toHaveLength(1);
    expect(normalHits[0]).toMatchObject({
      id: item!.id,
      title: "Minimalist Grid System",
      collectionId: aliceCol.id,
      collectionTitle: "Alice Design",
    });
    expect(normalHits[0]).not.toHaveProperty("textEmbedding");
    expect(normalHits[0]).not.toHaveProperty("imageEmbedding");
    expect(normalHits[0]).not.toHaveProperty("pageContent");
    expect(normalHits[0]).not.toHaveProperty("searchVector");
  });
});
