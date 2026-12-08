import { useEffect } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { LayoutGrid } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { GalleryAddLink } from "~/components/gallery/gallery-add-link";
import { GallerySearch } from "~/components/gallery/gallery-search";
import { CONTROL_SURFACE, KEYCAP_CLASS } from "~/lib/ui-tokens";
import { InboxButton } from "./actions/inbox";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return !!target.closest('[contenteditable="true"], [role="textbox"]');
}

export const HeaderActions = () => {
  const { collectionId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: collections } = useUserCollections();
  const activeCollection = collections?.find((c) => c.id === collectionId);
  const activeSubCollectionId = searchParams.get("sub");
  const galleryHref = collectionId ? `/gallery/${collectionId}` : "/gallery";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== "g") return;
      if (isEditableTarget(e.target)) return;
      // Don't hijack G while a dialog/modal is open (e.g. Cmd+K or create key)
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      e.preventDefault();
      navigate(galleryHref);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [galleryHref, navigate]);

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <Link
        to={galleryHref}
        title="Open Gallery (G)"
        className={cn(
          "h-9 md:h-8 rounded-full px-2.5 sm:pl-3 sm:pr-2 inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground active:scale-[0.97] transition-[transform,background-color,color] duration-150",
          CONTROL_SURFACE,
        )}
      >
        <LayoutGrid className="size-3.5 shrink-0" />
        <span className="hidden sm:inline leading-none">Gallery</span>
        <kbd className={cn(KEYCAP_CLASS, "hidden sm:inline-flex ml-0.5")}>
          G
        </kbd>
      </Link>
      <InboxButton />
      <GallerySearch
        collections={collections ?? []}
        activeCollectionId={collectionId}
        activeCollectionTitle={activeCollection?.title}
        basePath="/dashboard"
        dataTour="search"
      />
      <GalleryAddLink
        collections={collections ?? []}
        collectionId={collectionId}
        collectionTitle={activeCollection?.title}
        activeSubCollectionId={activeSubCollectionId}
      />
    </div>
  );
};
