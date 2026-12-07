import { memo } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Bookmark, Moon, Sun, X } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { useTheme } from "~/components/providers/theme-provider";
import { isBookmarkCollectionTitle, type GalleryCollection } from "./types";

interface GallerySidebarProps {
  collections: GalleryCollection[];
  activeCollectionId: string | undefined;
  onSelectCollection: (collectionId: string) => void;
  isLoading: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const GallerySidebar = memo(function GallerySidebar({
  collections,
  activeCollectionId,
  onSelectCollection,
  isLoading,
  mobileOpen,
  onCloseMobile,
}: GallerySidebarProps) {
  const { theme, setTheme } = useTheme();

  const sharedCollections = collections.filter((c) => c.isShared);
  const bookmarkCollections = collections.filter(
    (c) => !c.isShared && isBookmarkCollectionTitle(c.title),
  );
  const personalCollections = collections.filter(
    (c) => !c.isShared && !isBookmarkCollectionTitle(c.title),
  );

  const handleSelect = (id: string) => {
    onSelectCollection(id);
    onCloseMobile();
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-background">
      {/* Top bar: Brand mark + back to dashboard */}
      <div className="flex items-center justify-between px-5 pt-5 pb-6">
        <Link
          to="/gallery"
          className="flex items-center gap-2.5 group"
          title="Dex Gallery"
        >
          <div className="size-8 rounded-lg bg-foreground text-background flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
            <img
              src="/logo.svg"
              alt="Dex"
              className="size-4 invert dark:invert-0"
            />
          </div>
          <span className="text-sm font-semibold tracking-tight text-foreground">
            Dex
          </span>
        </Link>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="size-3.5" />
            ) : (
              <Moon className="size-3.5" />
            )}
          </button>

          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1 rounded-full border border-border/80 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
            title="Back to Dashboard"
          >
            <ArrowLeft className="size-3" />
            <span>App</span>
          </Link>

          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
              className="md:hidden size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Collections navigation */}
      <nav className="flex-1 overflow-y-auto px-5 pb-8 space-y-7">
        {isLoading ? (
          <div className="space-y-3 pt-2">
            <div className="h-3 w-14 rounded bg-muted animate-pulse" />
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-4 w-3/4 rounded bg-muted/70 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            {sharedCollections.length > 0 && (
              <SidebarSection
                label="Shared"
                collections={sharedCollections}
                activeCollectionId={activeCollectionId}
                onSelect={handleSelect}
              />
            )}

            {personalCollections.length > 0 && (
              <SidebarSection
                label="Collections"
                collections={personalCollections}
                activeCollectionId={activeCollectionId}
                onSelect={handleSelect}
              />
            )}

            {bookmarkCollections.length > 0 && (
              <SidebarSection
                label="Saved"
                collections={bookmarkCollections}
                activeCollectionId={activeCollectionId}
                onSelect={handleSelect}
                isBookmarkSection
              />
            )}

            {collections.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No collections yet.
              </p>
            )}
          </>
        )}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop fixed rail */}
      <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:fixed md:inset-y-0 md:left-0 z-30 border-r border-border/50 bg-background">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-background/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative w-64 max-w-[80vw] h-full border-r border-border bg-background shadow-xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
});

function SidebarSection({
  label,
  collections,
  activeCollectionId,
  onSelect,
  isBookmarkSection = false,
}: {
  label: string;
  collections: GalleryCollection[];
  activeCollectionId: string | undefined;
  onSelect: (id: string) => void;
  isBookmarkSection?: boolean;
}) {
  return (
    <div>
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground/70 mb-2.5">
        {label}
      </p>
      <ul className="space-y-1">
        {collections.map((collection) => {
          const isActive = collection.id === activeCollectionId;
          return (
            <li key={collection.id}>
              <button
                type="button"
                onClick={() => onSelect(collection.id)}
                className={cn(
                  "w-full flex items-center gap-2 py-1 text-left text-[13.5px] leading-snug transition-colors cursor-pointer group",
                  isActive
                    ? "text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {isBookmarkSection && (
                  <Bookmark
                    className={cn(
                      "size-3.5 shrink-0",
                      isActive ? "fill-current" : "opacity-70",
                    )}
                  />
                )}
                <span className="truncate">{collection.title}</span>
                {isActive && (
                  <span
                    className="size-1.5 rounded-full bg-foreground shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
