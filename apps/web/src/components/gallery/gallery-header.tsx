import { memo } from "react";
import { ChevronDown, Menu, Search, User, X } from "@repo/ui/icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/components/ui/dropdown-menu";
import { cn } from "@repo/ui/lib/utils";
import { authClient } from "~/lib/auth-client";
import type { GallerySort, GallerySubCollection } from "./types";

interface GalleryHeaderProps {
  title: string;
  subtitle?: string;
  subCollections: GallerySubCollection[];
  activeSubCollectionId: string | null;
  onSelectSubCollection: (id: string | null) => void;
  sort: GallerySort;
  onSortChange: (sort: GallerySort) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenMobileSidebar: () => void;
  isLoading: boolean;
}

const SORT_LABELS: Record<GallerySort, string> = {
  recent: "Recent",
  oldest: "Oldest",
  title: "A–Z",
};

export const GalleryHeader = memo(function GalleryHeader({
  title,
  subtitle,
  subCollections,
  activeSubCollectionId,
  onSelectSubCollection,
  sort,
  onSortChange,
  searchQuery,
  onSearchChange,
  onOpenMobileSidebar,
  isLoading,
}: GalleryHeaderProps) {
  const { data: session } = authClient.useSession();
  const userImage = session?.user?.image;
  const userName = session?.user?.name;

  return (
    <header className="sticky top-0 z-20 bg-background/85 backdrop-blur-md pt-5 pb-4 px-5 md:px-8 space-y-4">
      {/* Top row: Collection title + inline description + search */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open collections menu"
            className="md:hidden -ml-1 mr-1 size-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0 self-center"
          >
            <Menu className="size-4" />
          </button>

          {isLoading ? (
            <div className="h-5 w-44 rounded bg-muted animate-pulse" />
          ) : (
            <>
              <h1 className="text-[15px] font-semibold text-foreground tracking-tight truncate">
                {title}
              </h1>
              {subtitle && (
                <span className="hidden sm:inline text-sm text-muted-foreground/80 truncate">
                  {subtitle}
                </span>
              )}
            </>
          )}
        </div>

        {/* Right controls: minimal search + profile button */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex items-center">
            <Search className="size-3.5 text-muted-foreground absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter..."
              className="h-8 w-32 sm:w-44 focus:w-48 sm:focus:w-56 transition-all rounded-full bg-muted/60 hover:bg-muted/90 focus:bg-muted pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground/70 outline-none border border-transparent focus:border-border"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear filter"
                className="absolute right-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            aria-label="Profile"
            title={userName ? `${userName} (Profile)` : "Profile"}
            className="size-8 rounded-full border border-border/80 bg-muted/70 hover:bg-muted text-foreground flex items-center justify-center overflow-hidden transition-colors cursor-pointer shrink-0"
          >
            {userImage ? (
              <img
                src={userImage}
                alt={userName ?? "Profile"}
                className="size-full object-cover"
              />
            ) : (
              <User className="size-4 text-muted-foreground" />
            )}
          </button>
        </div>
      </div>

      {/* Second row: Subcollection tag pills + Sort pill */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0">
          <button
            type="button"
            onClick={() => onSelectSubCollection(null)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] transition-colors cursor-pointer",
              activeSubCollectionId === null
                ? "bg-foreground text-background font-medium"
                : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            All
          </button>

          {subCollections.map((sub) => {
            const isActive = activeSubCollectionId === sub.id;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => onSelectSubCollection(isActive ? null : sub.id)}
                className={cn(
                  "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] transition-colors cursor-pointer",
                  isActive
                    ? "bg-foreground text-background font-medium"
                    : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {sub.title}
              </button>
            );
          })}
        </div>

        {/* Sort pill */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-muted/60 hover:bg-muted px-3 py-1.5 text-[13px] text-foreground/90 transition-colors cursor-pointer"
            >
              <span>{SORT_LABELS[sort]}</span>
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-28">
            {(["recent", "oldest", "title"] as const).map((option) => (
              <DropdownMenuItem
                key={option}
                onClick={() => onSortChange(option)}
                className={cn(
                  "cursor-pointer text-xs",
                  sort === option && "font-medium",
                )}
              >
                {SORT_LABELS[option]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
});
