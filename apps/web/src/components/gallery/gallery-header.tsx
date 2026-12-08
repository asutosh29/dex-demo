import { memo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ChevronDown,
  LogOut,
  Menu,
  PanelLeft,
  Settings,
  User,
  Users,
  X,
} from "@repo/ui/icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/components/ui/dropdown-menu";
import { cn } from "@repo/ui/lib/utils";
import { authClient } from "~/lib/auth-client";
import { CONTROL_SURFACE, POPOVER_SURFACE } from "~/lib/ui-tokens";
import { GalleryAddLink } from "./gallery-add-link";
import { GallerySearch } from "./gallery-search";
import type {
  GalleryCollection,
  GalleryPerson,
  GallerySort,
  GallerySubCollection,
} from "./types";

interface GalleryHeaderProps {
  collections?: GalleryCollection[];
  activeCollectionId?: string;
  title: string;
  subCollections: GallerySubCollection[];
  activeSubCollectionId: string | null;
  activeSubCollectionTitle?: string;
  onSelectCollection?: (collectionId: string) => void;
  onJumpToSubCollection?: (collectionId: string, subId: string) => void;
  subtitle?: string;
  tags: string[];
  activeTags: string[];
  onToggleTag: (tag: string) => void;
  people: GalleryPerson[];
  activePersonIds: string[];
  onTogglePerson: (personId: string) => void;
  onClearPeople: () => void;
  onClearFilters: () => void;
  sort: GallerySort;
  onSortChange: (sort: GallerySort) => void;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onOpenMobileSidebar: () => void;
  isLoading: boolean;
}

const SORT_LABELS: Record<GallerySort, string> = {
  recent: "Recent",
  oldest: "Oldest",
  title: "A–Z",
};

export const GalleryHeader = memo(function GalleryHeader({
  collections = [],
  activeCollectionId,
  title,
  subCollections = [],
  activeSubCollectionId,
  activeSubCollectionTitle,
  onSelectCollection,
  onJumpToSubCollection,
  subtitle,
  tags,
  activeTags,
  onToggleTag,
  people,
  activePersonIds,
  onTogglePerson,
  onClearPeople,
  onClearFilters,
  sort,
  onSortChange,
  sidebarCollapsed,
  onExpandSidebar,
  onOpenMobileSidebar,
  isLoading,
}: GalleryHeaderProps) {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const userImage = session?.user?.image;
  const userName = session?.user?.name;
  const userEmail = session?.user?.email;

  const handleLogout = async () => {
    await authClient.signOut();
    navigate("/");
  };

  const hasFilters = tags.length > 0 || people.length > 1;
  const activeFilterCount = activeTags.length + activePersonIds.length;

  const filterBar = hasFilters ? (
    <UnifiedFilterBar
      tags={tags}
      activeTags={activeTags}
      onToggleTag={onToggleTag}
      people={people}
      activePersonIds={activePersonIds}
      onTogglePerson={onTogglePerson}
      onClearPeople={onClearPeople}
      onClearFilters={onClearFilters}
      activeFilterCount={activeFilterCount}
    />
  ) : null;

  return (
    <header className="sticky top-0 z-20 bg-background/85 backdrop-blur-md py-3.5 px-5 md:px-8 space-y-2.5 lg:space-y-0">
      {/* Single-row compact bar on desktop */}
      <div className="flex items-center justify-between gap-3 min-h-9">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open collections menu"
            className="md:hidden -ml-1 size-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer shrink-0"
          >
            <Menu className="size-4" />
          </button>

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={onExpandSidebar}
              aria-label="Expand sidebar"
              title="Expand sidebar (Ctrl+B)"
              className="hidden md:flex -ml-1 size-8 rounded-full items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeft className="size-4" />
            </button>
          )}

          {isLoading ? (
            <div className="h-5 w-32 rounded bg-muted animate-pulse shrink-0" />
          ) : (
            <div className="flex items-baseline gap-2 shrink-0 max-w-[200px]">
              <h1 className="text-[15px] font-semibold text-foreground tracking-tight truncate leading-none">
                {activeSubCollectionTitle ?? title}
              </h1>
              {subtitle && !hasFilters && (
                <span className="hidden xl:inline text-xs text-muted-foreground/75 truncate leading-none">
                  {subtitle}
                </span>
              )}
            </div>
          )}

          {hasFilters && (
            <>
              <span
                className="hidden lg:block h-4 w-px bg-border/70 shrink-0 mx-0.5"
                aria-hidden="true"
              />
              <div className="hidden lg:flex items-center min-w-0 flex-1">
                {filterBar}
              </div>
            </>
          )}
        </div>

        {/* Right controls: sort + shortcut pills (Cmd+K, Ctrl+V) + profile */}
        <div className="flex items-center gap-2 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full h-8 px-3.5 text-[13px] leading-none text-foreground cursor-pointer data-[state=open]:bg-zinc-200 dark:data-[state=open]:bg-muted",
                  CONTROL_SURFACE,
                )}
              >
                <span className="leading-none">{SORT_LABELS[sort]}</span>
                <ChevronDown
                  className="size-3.5 shrink-0 text-muted-foreground"
                  strokeWidth={1.75}
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              className={cn("min-w-[168px]", POPOVER_SURFACE)}
            >
              {(["recent", "oldest", "title"] as const).map((option) => {
                const isSelected = sort === option;
                return (
                  <DropdownMenuItem
                    key={option}
                    onClick={() => onSortChange(option)}
                    className="cursor-pointer rounded-xl px-3 py-2 text-[13.5px] flex items-center justify-between gap-4 focus:bg-zinc-100 dark:focus:bg-muted/80"
                  >
                    <span
                      className={cn(
                        isSelected
                          ? "text-foreground font-medium"
                          : "text-foreground/85",
                      )}
                    >
                      {SORT_LABELS[option]}
                    </span>
                    {isSelected && (
                      <Check
                        className="size-4 text-foreground shrink-0"
                        strokeWidth={1.75}
                      />
                    )}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="flex items-center gap-1.5">
            <GallerySearch
              collections={collections}
              subCollections={subCollections}
              activeCollectionId={activeCollectionId}
              activeCollectionTitle={title}
              activeSubCollectionId={activeSubCollectionId}
              onSelectCollection={onSelectCollection}
              onSelectSubCollection={onJumpToSubCollection}
            />

            <GalleryAddLink
              collectionId={activeCollectionId}
              collectionTitle={title}
              subCollections={subCollections}
              activeSubCollectionId={activeSubCollectionId}
            />
          </div>

          <span
            className="hidden sm:block h-4 w-px bg-border/60 shrink-0 mx-0.5"
            aria-hidden="true"
          />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Profile menu"
                title={userName ? `${userName}` : "Profile"}
                className={cn(
                  "size-8 rounded-full text-foreground flex items-center justify-center overflow-hidden cursor-pointer shrink-0",
                  CONTROL_SURFACE,
                )}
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
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              className={cn("w-52", POPOVER_SURFACE)}
            >
              {(userName || userEmail) && (
                <>
                  <DropdownMenuLabel className="px-2.5 py-2 font-normal">
                    {userName && (
                      <p className="text-xs font-medium text-foreground truncate">
                        {userName}
                      </p>
                    )}
                    {userEmail && (
                      <p className="text-[11px] text-muted-foreground truncate">
                        {userEmail}
                      </p>
                    )}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-border/60" />
                </>
              )}
              <DropdownMenuItem
                onClick={() => navigate("/settings/mcp")}
                className="cursor-pointer rounded-lg text-xs gap-2"
              >
                <Settings className="size-3.5 text-muted-foreground" />
                <span>Settings</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleLogout}
                className="cursor-pointer rounded-lg text-xs gap-2 text-destructive focus:text-destructive"
              >
                <LogOut className="size-3.5" />
                <span>Log out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Compact second row only on smaller screens (< lg) */}
      {hasFilters && <div className="lg:hidden">{filterBar}</div>}
    </header>
  );
});

function PersonAvatar({
  person,
  size = "sm",
}: {
  person: GalleryPerson;
  size?: "xs" | "sm";
}) {
  const [failed, setFailed] = useState(false);
  const initial = person.name.trim()[0]?.toUpperCase() || "?";

  return (
    <span
      className={cn(
        "rounded-full overflow-hidden flex items-center justify-center shrink-0 bg-muted font-semibold text-foreground ring-1 ring-black/8 dark:ring-white/15",
        size === "xs" ? "size-4 text-[9px]" : "size-5 text-[10px]",
      )}
    >
      {person.image && !failed ? (
        <img
          src={person.image}
          alt={person.name}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        initial
      )}
    </span>
  );
}

function UnifiedFilterBar({
  tags,
  activeTags,
  onToggleTag,
  people,
  activePersonIds,
  onTogglePerson,
  onClearPeople,
  onClearFilters,
  activeFilterCount,
}: {
  tags: string[];
  activeTags: string[];
  onToggleTag: (tag: string) => void;
  people: GalleryPerson[];
  activePersonIds: string[];
  onTogglePerson: (personId: string) => void;
  onClearPeople: () => void;
  onClearFilters: () => void;
  activeFilterCount: number;
}) {
  const activeTagSet = new Set(activeTags);
  const activePersonSet = new Set(activePersonIds);
  const selectedPeople = people.filter((p) => activePersonSet.has(p.id));
  const isAllActive = activeFilterCount === 0;

  return (
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      {/* Unified "All" reset pill */}
      <button
        type="button"
        onClick={onClearFilters}
        aria-pressed={isAllActive}
        className={cn(
          "shrink-0 rounded-full h-7 px-3 text-xs font-medium whitespace-nowrap select-none cursor-pointer",
          "transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none",
          isAllActive
            ? "bg-foreground text-background"
            : "bg-zinc-200/65 text-zinc-700 dark:bg-muted/70 dark:text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-zinc-200 [@media(hover:hover)_and_(pointer:fine)]:hover:text-zinc-950 dark:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted dark:[@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
        )}
      >
        All
      </button>

      {/* Multi-select People filter popover */}
      {people.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={
                selectedPeople.length > 0
                  ? `Filtered by ${selectedPeople.length} ${selectedPeople.length === 1 ? "person" : "people"}`
                  : "Filter by people"
              }
              title={
                selectedPeople.length > 0
                  ? selectedPeople.map((p) => p.name).join(", ")
                  : "Filter by people"
              }
              className={cn(
                "shrink-0 inline-flex items-center gap-1 rounded-full h-7 px-2 text-xs font-medium whitespace-nowrap select-none cursor-pointer",
                "transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none",
                selectedPeople.length > 0
                  ? "bg-foreground text-background"
                  : "bg-zinc-200/65 text-zinc-700 dark:bg-muted/70 dark:text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-zinc-200 [@media(hover:hover)_and_(pointer:fine)]:hover:text-zinc-950 dark:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted dark:[@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
              )}
            >
              {selectedPeople.length > 0 ? (
                <>
                  <span className="flex items-center -space-x-1.5">
                    {selectedPeople.slice(0, 2).map((person) => (
                      <PersonAvatar key={person.id} person={person} size="xs" />
                    ))}
                  </span>
                  <span className="tabular-nums pl-0.5">
                    {selectedPeople.length}
                  </span>
                </>
              ) : (
                <Users className="size-3.5 shrink-0 opacity-80" />
              )}
              <ChevronDown
                className={cn(
                  "size-3 shrink-0",
                  selectedPeople.length > 0
                    ? "text-background/75"
                    : "text-muted-foreground",
                )}
                strokeWidth={1.75}
              />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="start"
            sideOffset={6}
            className={cn("min-w-[210px]", POPOVER_SURFACE)}
          >
            <div className="flex items-center justify-between px-2.5 py-1.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                Filter by person
              </span>
              {selectedPeople.length > 0 && (
                <button
                  type="button"
                  onClick={onClearPeople}
                  className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                >
                  Clear
                </button>
              )}
            </div>

            {people.map((person) => {
              const isSelected = activePersonSet.has(person.id);
              return (
                <DropdownMenuItem
                  key={person.id}
                  onSelect={(e) => {
                    e.preventDefault();
                    onTogglePerson(person.id);
                  }}
                  className="cursor-pointer rounded-xl px-2.5 py-2 text-[13px] flex items-center justify-between gap-3 focus:bg-zinc-100 dark:focus:bg-muted/80"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <PersonAvatar person={person} size="sm" />
                    <span
                      className={cn(
                        "truncate",
                        isSelected
                          ? "text-foreground font-medium"
                          : "text-foreground/85",
                      )}
                    >
                      {person.name}
                    </span>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {person.itemCount}
                    </span>
                  </div>
                  {isSelected && (
                    <Check
                      className="size-3.5 text-foreground shrink-0"
                      strokeWidth={2}
                    />
                  )}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* Multi-select scrollable tag pills */}
      {tags.length > 0 && (
        <div className="overflow-x-auto no-scrollbar py-0.5 min-w-0">
          <div className="inline-flex items-center gap-1.5">
            {tags.map((tag) => {
              const isSelected = activeTagSet.has(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onToggleTag(tag)}
                  className={cn(
                    "shrink-0 inline-flex items-center gap-1 rounded-full h-7 px-3 text-xs font-medium whitespace-nowrap select-none cursor-pointer",
                    "transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none",
                    isSelected
                      ? "bg-foreground text-background"
                      : "bg-zinc-200/65 text-zinc-700 dark:bg-muted/70 dark:text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-zinc-200 [@media(hover:hover)_and_(pointer:fine)]:hover:text-zinc-950 dark:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted dark:[@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {isSelected && (
                    <Check className="size-3 shrink-0" strokeWidth={2.25} />
                  )}
                  <span>{tag}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* One-click Clear pill sitting snug right after the pills */}
      {activeFilterCount > 1 && (
        <button
          type="button"
          onClick={onClearFilters}
          aria-label="Clear all filters"
          title="Clear all filters"
          className="shrink-0 inline-flex items-center gap-1 rounded-full h-7 px-2.5 text-[11.5px] font-medium bg-zinc-200/45 hover:bg-zinc-200/85 dark:bg-muted/45 dark:hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <X className="size-3" />
          <span>Clear</span>
        </button>
      )}
    </div>
  );
}
