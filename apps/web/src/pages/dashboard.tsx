import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence } from "motion/react";
import { ArrowRight } from "@repo/ui/icons";
import { authClient } from "~/lib/auth-client";
import { trpc, type RouterOutputs } from "~/lib/trpc";
import { WelcomeState } from "~/components/dashboard/onboarding";
import { OnboardingTour } from "~/components/dashboard/onboarding/onboarding-tour";
import { GalleryCard } from "~/components/gallery/gallery-card";
import { GalleryItemDetail } from "~/components/gallery/gallery-item-detail";
import { useBookmarks } from "~/components/gallery/use-bookmarks";
import type {
  GalleryCollection,
  GalleryItem,
} from "~/components/gallery/types";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { useOnboardingStore } from "~/lib/stores/onboarding-store";
import { getTimeBasedGreeting } from "~/lib/utils";

export type RecentItem = RouterOutputs["items"]["getRecents"][number];

function toGalleryItem(item: RecentItem): GalleryItem {
  return {
    id: item.id,
    url: item.url,
    title: item.title,
    tldr: item.tldr,
    tags: item.tags,
    favicon: item.favicon,
    image: item.image,
    type: item.type,
    creatorId: item.creatorId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    subCollection: null,
  };
}

export default function Dashboard() {
  const { data: session } = authClient.useSession();
  const firstName = session?.user.name?.split(" ")[0];
  const currentUser = session?.user
    ? { name: session.user.name, image: session.user.image }
    : null;

  const { data: recentItems, isLoading } = trpc.items.getRecents.useQuery({
    limit: 9,
  });

  const { data: counts } =
    trpc.collections.getCollectionsAndItemsCount.useQuery();
  const totalCollections = counts?.length;
  const totalItems = counts?.reduce((acc, curr) => acc + curr.itemCount, 0);

  const { hasCompletedOnboarding } = useOnboardingStore();
  const isNewUser = totalCollections === 0 && totalItems === 0;
  const shouldShowOnboarding = isNewUser && !hasCompletedOnboarding;

  // New accounts get the tour on their first visit (once the sidebar's
  // collections are in, so the tour can point at them).
  const { data: onboarding } = trpc.onboarding.get.useQuery();
  const { data: collections } = useUserCollections();
  const showTour = !!onboarding?.showTour && !!collections;

  if (shouldShowOnboarding) {
    return <WelcomeState />;
  }

  return (
    <DashboardHome
      firstName={firstName}
      owner={currentUser}
      collections={collections}
      totalItems={totalItems}
      totalCollections={totalCollections}
      recentItems={recentItems}
      isLoading={isLoading}
    >
      {showTour && <OnboardingTour onboarding={onboarding} />}
    </DashboardHome>
  );
}

// An ellipsis until the count loads, so it never reads "undefined items".
const plural = (n: number | undefined, word: string) =>
  n === undefined ? "…" : `${n} ${n === 1 ? word : `${word}s`}`;

/** The home feed: greeting, counts and gallery-styled recent captures. */
export function DashboardHome({
  firstName,
  owner,
  collections,
  totalItems,
  totalCollections,
  recentItems,
  isLoading = false,
  children,
}: {
  firstName: string | undefined;
  owner?: { name?: string | null; image?: string | null } | null;
  collections?: GalleryCollection[];
  totalItems: number | undefined;
  totalCollections: number | undefined;
  recentItems: RecentItem[] | undefined;
  isLoading?: boolean;
  /** Shown between the greeting and the feed. */
  children?: ReactNode;
}) {
  // Picked once: the greeting is random, so re-renders would reshuffle it.
  const [greeting] = useState(getTimeBasedGreeting);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const { isBookmarked, toggleBookmark, pendingIds } =
    useBookmarks(collections);

  const items = recentItems ?? [];
  const activeRecent =
    activeIndex !== null && activeIndex >= 0 && activeIndex < items.length
      ? items[activeIndex]
      : null;

  return (
    <>
      <main className="w-full max-w-6xl mx-auto px-4 md:px-8 pt-6 pb-[calc(3rem+env(safe-area-inset-bottom,0px))] space-y-8 sm:space-y-12">
        {/* Header */}
        <div className="text-center space-y-3 sm:space-y-4 mt-4 sm:mt-10">
          <h1 className="text-3xl sm:text-4xl 2xl:text-5xl font-display font-light">
            {greeting},{" "}
            <span className="italic text-muted-foreground">{firstName}.</span>
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground 2xl:text-lg">
            Your second brain holds{" "}
            <span className="text-foreground">
              {plural(totalItems, "item")}
            </span>{" "}
            across{" "}
            <span className="text-foreground">
              {plural(totalCollections, "collection")}
            </span>
            .
          </p>
        </div>

        {children}

        {/* Recent Captures Section — Gallery masonry cards with dark gradient heading */}
        {(isLoading || items.length > 0) && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-widest">
                Recent Captures
              </h2>
              <Link
                to="/gallery"
                className="inline-flex items-center gap-1 rounded-full h-8 md:h-7 px-3 text-xs font-medium text-muted-foreground hover:text-foreground bg-zinc-200/65 hover:bg-zinc-200/95 dark:bg-muted/70 dark:hover:bg-muted active:scale-[0.97] transition-[transform,background-color,color] duration-150"
              >
                <span>Open Gallery</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {isLoading ? (
              <div className="columns-1 sm:columns-2 lg:columns-3 gap-4">
                {["h-56", "h-64", "h-48", "h-60", "h-52", "h-56"].map(
                  (h, i) => (
                    <div
                      key={i}
                      className={`mb-4 break-inside-avoid rounded-2xl bg-muted/60 animate-pulse ${h}`}
                    />
                  ),
                )}
              </div>
            ) : (
              <div className="columns-1 sm:columns-2 lg:columns-3 gap-4">
                {items.map((item, idx) => (
                  <div key={`${item.collectionId}:${item.id}`} data-feed-row>
                    <GalleryCard
                      item={toGalleryItem(item)}
                      owner={owner}
                      isBookmarked={isBookmarked(item.id)}
                      isBookmarkPending={pendingIds.has(item.id)}
                      onToggleBookmark={toggleBookmark}
                      onSelect={() => setActiveIndex(idx)}
                      showTitleOverlay
                      collectionLabel={item.collectionTitle ?? undefined}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <AnimatePresence>
        {activeRecent && (
          <GalleryItemDetail
            key="dashboard-item-detail"
            item={toGalleryItem(activeRecent)}
            collectionTitle={activeRecent.collectionTitle || "Recent"}
            owner={owner}
            sidebarCollapsed
            isBookmarked={isBookmarked(activeRecent.id)}
            isBookmarkPending={pendingIds.has(activeRecent.id)}
            hasPrev={activeIndex !== null && activeIndex > 0}
            hasNext={activeIndex !== null && activeIndex < items.length - 1}
            onClose={() => setActiveIndex(null)}
            onPrev={() =>
              setActiveIndex((prev) =>
                prev !== null && prev > 0 ? prev - 1 : prev,
              )
            }
            onNext={() =>
              setActiveIndex((prev) =>
                prev !== null && prev < items.length - 1 ? prev + 1 : prev,
              )
            }
            onToggleBookmark={toggleBookmark}
          />
        )}
      </AnimatePresence>
    </>
  );
}
