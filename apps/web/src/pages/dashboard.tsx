import { authClient } from "~/lib/auth-client";
import { trpc } from "~/lib/trpc";
import { ArrowRight, Globe } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { TAG_PILL_CLASS } from "~/lib/ui-tokens";
import { useState, lazy, Suspense, type ReactNode } from "react";
import type { RouterOutputs } from "~/lib/trpc";

const PreviewDialog = lazy(
  () =>
    import("~/components/dashboard/collections/collection-card/preview-dialog"),
);
import { AnimatedGroup } from "@repo/ui/components/ui/animated-group";
import { WelcomeState } from "~/components/dashboard/onboarding";
import { OnboardingTour } from "~/components/dashboard/onboarding/onboarding-tour";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { useOnboardingStore } from "~/lib/stores/onboarding-store";
import { getTimeBasedGreeting } from "~/lib/utils";

export type RecentItem = RouterOutputs["items"]["getRecents"][number];

const formatDate = (date: Date | string) => {
  const d = new Date(date);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

const getDomain = (url: string) => {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
};

export function RecentItemRow({ item }: { item: RecentItem }) {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <div
        onClick={() => setDialogOpen(true)}
        data-feed-row
        className="group py-4 rounded-2xl cursor-pointer hover:bg-zinc-200/50 dark:hover:bg-muted/55 transition-colors -mx-4 px-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              {item.favicon ? (
                <img
                  src={item.favicon}
                  alt="Favicon"
                  width={16}
                  height={16}
                  className="size-4 rounded-sm shrink-0"
                />
              ) : (
                <Globe className="size-4 text-muted-foreground shrink-0" />
              )}
              <h3 className="truncate max-w-[44ch] text-[14.5px] font-medium tracking-tight text-foreground">
                {item.title}
              </h3>
              <span className="text-xs text-muted-foreground">
                {getDomain(item.url)}
              </span>
              {item.collectionTitle && (
                <span className="rounded-full bg-foreground/8 dark:bg-foreground/12 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {item.collectionTitle}
                </span>
              )}
            </div>
            <p className="text-[13.5px] text-muted-foreground line-clamp-2 leading-relaxed">
              {item.tldr}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              {item.tags?.slice(0, 3).map((tag) => (
                <span key={tag} className={TAG_PILL_CLASS}>
                  {tag}
                </span>
              ))}
              {item.tags && item.tags.length > 3 && (
                <span className={cn(TAG_PILL_CLASS, "tabular-nums")}>
                  +{item.tags.length - 3}
                </span>
              )}
              <span className="text-xs text-muted-foreground/80 ml-auto">
                {formatDate(item.createdAt)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <Suspense fallback={null}>
        <PreviewDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          item={item}
        />
      </Suspense>
    </>
  );
}

export default function Dashboard() {
  const { data: session } = authClient.useSession();
  const firstName = session?.user.name?.split(" ")[0];

  const { data: recentItems, isLoading } = trpc.items.getRecents.useQuery({
    limit: 3,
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

/** The home feed: greeting, counts and the latest saves. */
export function DashboardHome({
  firstName,
  totalItems,
  totalCollections,
  recentItems,
  isLoading = false,
  children,
}: {
  firstName: string | undefined;
  totalItems: number | undefined;
  totalCollections: number | undefined;
  recentItems: RecentItem[] | undefined;
  isLoading?: boolean;
  /** Shown between the greeting and the feed. */
  children?: ReactNode;
}) {
  // Picked once: the greeting is random, so re-renders would reshuffle it.
  const [greeting] = useState(getTimeBasedGreeting);

  return (
    <main className="max-w-4xl mx-auto p-6 space-y-12">
      {/* Header */}
      <div className="text-center space-y-4 mt-12">
        <h1 className="text-4xl 2xl:text-5xl font-display font-light">
          {greeting},{" "}
          <span className="italic text-muted-foreground">{firstName}.</span>
        </h1>
        <p className="text-muted-foreground 2xl:text-lg">
          Your second brain holds{" "}
          <span className="text-foreground">{plural(totalItems, "item")}</span>{" "}
          across{" "}
          <span className="text-foreground">
            {plural(totalCollections, "collection")}
          </span>
          .
        </p>
      </div>

      {children}

      {/* Recent Captures Section */}
      {recentItems && recentItems.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-widest inline-flex items-center">
              Recent Captures <ArrowRight className="size-4 ml-1" />
            </h2>
          </div>

          <AnimatedGroup preset="slide-down" className="space-y-2">
            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">
                Loading...
              </div>
            ) : (
              // One row per collection the item is in, so key by both.
              recentItems.map((item) => (
                <RecentItemRow
                  key={`${item.collectionId}:${item.id}`}
                  item={item}
                />
              ))
            )}
          </AnimatedGroup>
        </div>
      )}
    </main>
  );
}
