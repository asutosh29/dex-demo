import { useEffect, useRef } from "react";
import { BookmarkPlus, Loader } from "@repo/ui/icons";
import { Input } from "@repo/ui/components/ui/input";
import { Kbd } from "@repo/ui/components/ui/kbd";
import { toast } from "@repo/ui/components/ui/sonner";
import { trpc } from "~/lib/trpc";

/** The link the tour saves: one we know reads well. */
export const TOUR_LINK = "https://xkcd.com/2347/";

/**
 * The tour's add-link box, filled in with a link. Enter really saves it
 * (into `collectionId`, when given), then calls `onDone`, whether the save
 * worked or not, so the tour never gets stuck on it.
 */
export function AddLinkBar({
  collectionId,
  onDone,
}: {
  collectionId: string | undefined;
  onDone: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const utils = trpc.useUtils();
  const save = trpc.items.create.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.items.getRecents.invalidate(),
        utils.collections.getCollectionsAndItemsCount.invalidate(),
        utils.collections.getUserCollections.invalidate(),
        utils.onboarding.get.invalidate(),
        collectionId
          ? utils.collections.get.invalidate({ id: collectionId })
          : utils.collections.get.invalidate(),
      ]);
      onDone();
    },
    onError: (error) => {
      toast.error(`Couldn't save the link: ${error.message}`);
      onDone();
    },
  });

  useEffect(() => inputRef.current?.focus(), []);

  return (
    <form
      data-tour="add-link"
      onSubmit={(e) => {
        e.preventDefault();
        if (!save.isPending) save.mutate({ url: TOUR_LINK, collectionId });
      }}
      className="relative rounded-lg"
    >
      {save.isPending ? (
        <Loader className="absolute top-1/2 left-3 size-5 -translate-y-1/2 animate-spin text-muted-foreground" />
      ) : (
        <BookmarkPlus className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
      )}
      <Input
        ref={inputRef}
        readOnly
        disabled={save.isPending}
        value={TOUR_LINK}
        aria-label="Link to save"
        className="h-12 bg-transparent pr-10 pl-10 text-lg"
      />
      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1">
        <Kbd>{save.isPending ? "Reading…" : "Enter ↵"}</Kbd>
      </div>
    </form>
  );
}
