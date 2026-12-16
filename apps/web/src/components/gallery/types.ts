import type { RouterOutputs } from "~/lib/trpc";

export type GalleryCollection =
  RouterOutputs["collections"]["getUserCollections"][number];

export type GalleryCollectionData = RouterOutputs["collections"]["get"];

export type GalleryItem = GalleryCollectionData["items"][number];

export type GallerySubCollection = GalleryCollectionData["children"][number];

export type GallerySort = "recent" | "oldest" | "title";

export interface GalleryPerson {
  id: string;
  name: string;
  image: string | null;
  itemCount: number;
}

export const BOOKMARK_COLLECTION_TITLE = "Bookmark";

export function isBookmarkCollectionTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  return normalized === "bookmark" || normalized === "bookmarks";
}

export function resolvePlayableVideoUrl(url?: string): string | undefined {
  return url || undefined;
}

export function isSafeHttpUrl(
  url: string | null | undefined,
  disallowOrigin?: string,
): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (disallowOrigin && parsed.origin === disallowOrigin) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
