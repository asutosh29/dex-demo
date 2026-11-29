import { describe, expect, it } from "vitest";
import { createApp } from "~/app";
import { createSignedInUser } from "./helpers/auth";

type TrpcResult<T> = { result: { data: T } };
type Collection = { id: string; title: string };

describe("collections via tRPC", () => {
  it("a signed-in user can create a collection and read it back", async () => {
    const app = await createApp();
    const { headers } = await createSignedInUser();

    const createHeaders = new Headers(headers);
    createHeaders.set("Content-Type", "application/json");
    const createRes = await app.fetch(
      new Request("http://localhost/api/trpc/collections.create", {
        method: "POST",
        headers: createHeaders,
        body: JSON.stringify({ title: "Reading list" }),
      }),
    );
    expect(createRes.status).toBe(200);
    const created = ((await createRes.json()) as TrpcResult<Collection>).result
      .data;
    expect(created.title).toBe("Reading list");

    const input = encodeURIComponent(JSON.stringify({ id: created.id }));
    const getRes = await app.fetch(
      new Request(`http://localhost/api/trpc/collections.get?input=${input}`, {
        headers,
      }),
    );
    expect(getRes.status).toBe(200);
    const fetched = ((await getRes.json()) as TrpcResult<Collection>).result
      .data;
    expect(fetched).toMatchObject({
      id: created.id,
      title: "Reading list",
      role: "owner",
      items: [],
    });

    const listRes = await app.fetch(
      new Request("http://localhost/api/trpc/collections.getUserCollections", {
        headers,
      }),
    );
    const listed = ((await listRes.json()) as TrpcResult<Collection[]>).result
      .data;
    expect(listed.map((c) => c.title)).toEqual(["Reading list"]);
  });
});
