import { trpc } from "~/lib/trpc";

/**
 * A collection by id. A missing (or inaccessible) one fails with
 * `COLLECTION_NOT_FOUND` at once, and no toast: the page shows its own
 * not-found state. Every observer of the query shares these options.
 */
export function useCollectionQuery(collectionId: string | undefined) {
  return trpc.collections.get.useQuery(
    { id: collectionId! },
    {
      enabled: !!collectionId,
      retry: (failureCount, error) =>
        error.data?.code !== "COLLECTION_NOT_FOUND" && failureCount < 3,
      meta: { skipGlobalError: true },
    },
  );
}
