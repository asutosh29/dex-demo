import { Link, useParams } from "react-router-dom";
import { LayoutGrid } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { GallerySearch } from "~/components/gallery/gallery-search";
import { CONTROL_SURFACE } from "~/lib/ui-tokens";
import { InboxButton } from "./actions/inbox";

export const HeaderActions = () => {
  const { collectionId } = useParams();
  const { data: collections } = useUserCollections();
  const activeCollection = collections?.find((c) => c.id === collectionId);

  return (
    <div className="flex items-center gap-2">
      <Link
        to={collectionId ? `/gallery/${collectionId}` : "/gallery"}
        className={cn(
          "h-8 rounded-full px-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground",
          CONTROL_SURFACE,
        )}
      >
        <LayoutGrid className="size-3.5 shrink-0" />
        <span className="hidden sm:inline leading-none">Gallery</span>
      </Link>
      <InboxButton />
      <GallerySearch
        collections={collections ?? []}
        activeCollectionId={collectionId}
        activeCollectionTitle={activeCollection?.title}
        basePath="/dashboard"
        dataTour="search"
      />
    </div>
  );
};
