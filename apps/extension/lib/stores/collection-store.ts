import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface Collection {
  id: string;
  title: string;
  isShared: boolean;
  memberCount: number;
}

export interface SubCollection {
  id: string;
  title: string;
  parentId: string;
}

interface CollectionStore {
  collections: Collection[];
  subCollections: SubCollection[];
  isLoading: boolean;
  error: string | null;
  setCollections: (collections: Collection[]) => void;
  setSubCollections: (subCollections: SubCollection[]) => void;
  addCollection: (collection: Collection) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
}

export const useCollectionStore = create<
  CollectionStore,
  [["zustand/persist", CollectionStore]]
>(
  persist(
    (set) => ({
      collections: [],
      subCollections: [],
      isLoading: false,
      error: null,
      setCollections: (collections) =>
        set(() => ({
          collections,
          error: null,
        })),
      setSubCollections: (subCollections) =>
        set(() => ({
          subCollections,
        })),
      addCollection: (collection) =>
        set((state) => ({
          collections: [collection, ...state.collections],
        })),
      setLoading: (isLoading) =>
        set(() => ({
          isLoading,
        })),
      setError: (error) =>
        set(() => ({
          error,
        })),
    }),
    {
      name: "collection-store",
    },
  ),
);
