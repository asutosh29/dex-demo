import { backendUrl } from "~/lib/backend-url";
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
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "video.twimg.com") {
      return `${backendUrl("api/media/proxy")}?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // Fall through to raw URL
  }
  return url;
}
