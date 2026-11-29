import { expect } from "vitest";
import type { App } from "~/app";

type TrpcResult<T> = { result: { data: T } };

/** Calls a tRPC mutation as the signed-in user and returns its data. */
export async function trpcMutation<T = unknown>(
  app: App,
  headers: Headers,
  path: string,
  input: unknown,
): Promise<T> {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  const res = await app.fetch(
    new Request(`http://localhost/api/trpc/${path}`, {
      method: "POST",
      headers: h,
      body: JSON.stringify(input),
    }),
  );
  expect(res.status, await res.clone().text()).toBe(200);
  return ((await res.json()) as TrpcResult<T>).result.data;
}

/** Calls a tRPC query as the signed-in user and returns its data. */
export async function trpcQuery<T = unknown>(
  app: App,
  headers: Headers,
  path: string,
  input?: unknown,
): Promise<T> {
  const qs =
    input === undefined
      ? ""
      : `?input=${encodeURIComponent(JSON.stringify(input))}`;
  const res = await app.fetch(
    new Request(`http://localhost/api/trpc/${path}${qs}`, { headers }),
  );
  expect(res.status, await res.clone().text()).toBe(200);
  return ((await res.json()) as TrpcResult<T>).result.data;
}
