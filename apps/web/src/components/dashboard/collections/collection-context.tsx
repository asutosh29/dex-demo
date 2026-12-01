import {
  createContext,
  use,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { trpc } from "~/lib/trpc";
import { useCollectionQuery } from "~/lib/hooks/use-collection-query";
import type { RouterOutputs } from "~/lib/trpc";

type CollectionData = RouterOutputs["collections"]["get"];
type FilterType = "link" | "note";

type SubCollectionUpdater =
  string | null | ((prev: string | null) => string | null);

interface CollectionContextValue {
  state: {
    collection: CollectionData | undefined;
    isLoading: boolean;
    /** The collection doesn't exist or isn't the viewer's. */
    notFound: boolean;
    filter: FilterType;
    activeSubCollection: string | null;
    items: CollectionData["items"];
    filteredItems: CollectionData["items"];
  };
  actions: {
    setFilter: (filter: FilterType) => void;
    setActiveSubCollection: (value: SubCollectionUpdater) => void;
    refetch: () => Promise<void>;
  };
  meta: {
    collectionId: string;
  };
}

const CollectionContext = createContext<CollectionContextValue | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useCollection() {
  const context = use(CollectionContext);
  if (!context) {
    throw new Error("useCollection must be used within CollectionProvider");
  }
  return context;
}

interface CollectionProviderProps {
  collectionId: string;
  filter: FilterType;
  activeSubCollection: string | null;
  onFilterChange: (filter: FilterType) => void;
  onSubCollectionChange: (value: SubCollectionUpdater) => void;
  children: ReactNode;
}

export function CollectionProvider({
  collectionId,
  filter,
  activeSubCollection,
  onFilterChange,
  onSubCollectionChange,
  children,
}: CollectionProviderProps) {
  const {
    data: collection,
    isLoading,
    error,
  } = useCollectionQuery(collectionId);
  const notFound = error?.data?.code === "COLLECTION_NOT_FOUND";

  const utils = trpc.useUtils();

  const items = useMemo(() => collection?.items ?? [], [collection]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (item.type !== filter) return false;
      if (activeSubCollection !== null) {
        return item.subCollection?.id === activeSubCollection;
      }
      return true;
    });
  }, [items, filter, activeSubCollection]);

  const refetch = useCallback(async () => {
    await utils.collections.get.invalidate({ id: collectionId });
  }, [utils, collectionId]);

  const actions = useMemo(
    () => ({
      setFilter: onFilterChange,
      setActiveSubCollection: onSubCollectionChange,
      refetch,
    }),
    [onFilterChange, onSubCollectionChange, refetch],
  );

  const meta = useMemo(() => ({ collectionId }), [collectionId]);

  const value = useMemo<CollectionContextValue>(
    () => ({
      state: {
        collection,
        isLoading,
        notFound,
        filter,
        activeSubCollection,
        items,
        filteredItems,
      },
      actions,
      meta,
    }),
    [
      collection,
      isLoading,
      notFound,
      filter,
      activeSubCollection,
      items,
      filteredItems,
      actions,
      meta,
    ],
  );

  return <CollectionContext value={value}>{children}</CollectionContext>;
}
