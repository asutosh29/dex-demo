import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ChevronDown,
  LogOut,
  Menu,
  PanelLeft,
  Settings,
  User,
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
import { GalleryAddLink } from "./gallery-add-link";
import { GallerySearch } from "./gallery-search";
import type { GalleryPerson, GallerySort, GallerySubCollection } from "./types";
import "./tabs-sliding.css";

interface GalleryHeaderProps {
  activeCollectionId?: string;
  title: string;
  subCollections: GallerySubCollection[];
  activeSubCollectionId: string | null;
  activeSubCollectionTitle?: string;
  subtitle?: string;
  tags: string[];
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
  people: GalleryPerson[];
  activePersonId: string | null;
  onSelectPerson: (personId: string | null) => void;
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

const CONTROL_SURFACE =
  "bg-zinc-200/65 hover:bg-zinc-200/95 dark:bg-muted/70 dark:hover:bg-muted transition-colors";

export const GalleryHeader = memo(function GalleryHeader({
  activeCollectionId,
  title,
  subCollections,
  activeSubCollectionId,
  activeSubCollectionTitle,
  subtitle,
  tags,
  activeTag,
  onSelectTag,
  people,
  activePersonId,
  onSelectPerson,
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

  const filterBar = hasFilters ? (
    <div className="flex items-center gap-2.5 min-w-0 flex-1">
      {people.length > 1 && (
        <PeoplePillBar
          people={people}
          activePersonId={activePersonId}
          onSelectPerson={onSelectPerson}
        />
      )}

      {people.length > 1 && tags.length > 0 && (
        <span className="h-4 w-px bg-border/70 shrink-0" aria-hidden="true" />
      )}

      {tags.length > 0 && (
        <div className="min-w-0 flex-1">
          <TagPillBar
            tags={tags}
            activeTag={activeTag}
            onSelectTag={onSelectTag}
          />
        </div>
      )}
    </div>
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

        {/* Right controls: Cmd+K search + sort + profile menu */}
        <div className="flex items-center gap-2 shrink-0">
          <GallerySearch
            activeCollectionId={activeCollectionId}
            activeCollectionTitle={title}
          />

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
              className="min-w-[168px] rounded-2xl border-0 ring-1 ring-black/6 dark:ring-white/10 shadow-[0_10px_30px_rgba(0,0,0,0.08)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.45)] bg-popover p-1.5"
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
              className="w-52 rounded-2xl border-0 ring-1 ring-black/6 dark:ring-white/10 shadow-[0_10px_30px_rgba(0,0,0,0.08)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.45)] bg-popover p-1.5"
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

          <GalleryAddLink
            collectionId={activeCollectionId}
            collectionTitle={title}
            subCollections={subCollections}
            activeSubCollectionId={activeSubCollectionId}
          />
        </div>
      </div>

      {/* Compact second row only on smaller screens (< lg) */}
      {hasFilters && <div className="lg:hidden">{filterBar}</div>}
    </header>
  );
});

const ALL_PERSON_KEY = "__all_people__";

function PersonAvatar({ person }: { person: GalleryPerson }) {
  const [failed, setFailed] = useState(false);
  const initial = person.name.trim()[0]?.toUpperCase() || "?";

  return (
    <span className="size-[22px] rounded-full overflow-hidden flex items-center justify-center shrink-0 bg-muted text-[10px] font-semibold text-foreground ring-1 ring-black/8 dark:ring-white/15">
      {person.image && !failed ? (
        <img
          src={person.image}
          alt={person.name}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </span>
  );
}

function PeoplePillBar({
  people,
  activePersonId,
  onSelectPerson,
}: {
  people: GalleryPerson[];
  activePersonId: string | null;
  onSelectPerson: (personId: string | null) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const hasMeasuredRef = useRef(false);
  const prevPeopleKeyRef = useRef<string | null>(null);

  const activeKey = activePersonId ?? ALL_PERSON_KEY;
  const peopleKey = people.map((p) => p.id).join("\0");

  const moveTo = useCallback(
    (animate: boolean) => {
      const bar = barRef.current;
      const pill = pillRef.current;
      if (!bar || !pill) return;

      const activeTab = bar.querySelector<HTMLButtonElement>(
        `[data-person-tab="${CSS.escape(activeKey)}"]`,
      );
      if (!activeTab) return;

      if (!animate) {
        const prev = pill.style.transition;
        pill.style.transition = "none";
        pill.style.transform = `translateX(${activeTab.offsetLeft}px)`;
        pill.style.width = `${activeTab.offsetWidth}px`;
        void pill.offsetWidth;
        pill.style.transition = prev;
      } else {
        pill.style.transform = `translateX(${activeTab.offsetLeft}px)`;
        pill.style.width = `${activeTab.offsetWidth}px`;
      }
      hasMeasuredRef.current = true;
    },
    [activeKey],
  );

  useLayoutEffect(() => {
    const listChanged =
      prevPeopleKeyRef.current !== null &&
      prevPeopleKeyRef.current !== peopleKey;
    prevPeopleKeyRef.current = peopleKey;

    moveTo(hasMeasuredRef.current && !listChanged);
  }, [moveTo, peopleKey]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => moveTo(false));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [moveTo]);

  return (
    <div className="shrink-0 max-w-[45%] overflow-x-auto no-scrollbar py-0.5">
      <div
        ref={barRef}
        className="t-tabs"
        role="tablist"
        aria-label="Filter by person"
      >
        <span ref={pillRef} className="t-tabs-pill" aria-hidden="true" />

        <button
          data-person-tab={ALL_PERSON_KEY}
          type="button"
          role="tab"
          aria-selected={activePersonId === null}
          onClick={() => onSelectPerson(null)}
          className="t-tab"
        >
          All
        </button>

        {people.map((person) => {
          const isSelected = activePersonId === person.id;
          return (
            <button
              key={person.id}
              data-person-tab={person.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-label={`Filter by ${person.name}`}
              title={`${person.name} (${person.itemCount})`}
              onClick={() => onSelectPerson(isSelected ? null : person.id)}
              className="t-tab t-tab-icon"
            >
              <PersonAvatar person={person} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

const ALL_TAG_KEY = "__all__";

function TagPillBar({
  tags,
  activeTag,
  onSelectTag,
}: {
  tags: string[];
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [clipInset, setClipInset] = useState<{
    left: number;
    right: number;
    animate: boolean;
  } | null>(null);
  const hasMeasuredRef = useRef(false);
  const prevTagsKeyRef = useRef<string | null>(null);

  const activeKey = activeTag ?? ALL_TAG_KEY;
  const tagsKey = tags.join("\0");

  const measure = useCallback(
    (shouldAnimate: boolean) => {
      const track = trackRef.current;
      if (!track) return;
      const activeEl = track.querySelector<HTMLButtonElement>(
        `[data-tag-pill="${CSS.escape(activeKey)}"]`,
      );
      if (!activeEl) return;

      const left = activeEl.offsetLeft;
      const right = Math.max(
        0,
        track.offsetWidth - (activeEl.offsetLeft + activeEl.offsetWidth),
      );
      setClipInset({ left, right, animate: shouldAnimate });
      hasMeasuredRef.current = true;
    },
    [activeKey],
  );

  useLayoutEffect(() => {
    const tagsChanged =
      prevTagsKeyRef.current !== null && prevTagsKeyRef.current !== tagsKey;
    prevTagsKeyRef.current = tagsKey;

    // Snap immediately on first mount or when switching collections/subcollections;
    // only slide when clicking between pills in the same tag bar.
    measure(hasMeasuredRef.current && !tagsChanged);
  }, [measure, tagsKey]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(track);
    return () => observer.disconnect();
  }, [measure]);

  const pillBaseClass =
    "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap select-none";

  return (
    <div className="overflow-x-auto no-scrollbar py-0.5">
      <div ref={trackRef} className="relative inline-flex items-center gap-1.5">
        {/* Base interactive pills */}
        <button
          data-tag-pill={ALL_TAG_KEY}
          type="button"
          onClick={() => onSelectTag(null)}
          className={cn(
            pillBaseClass,
            "cursor-pointer bg-zinc-200/65 text-zinc-700 dark:bg-muted/70 dark:text-muted-foreground",
            "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-zinc-200 [@media(hover:hover)_and_(pointer:fine)]:hover:text-zinc-950",
            "dark:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted dark:[@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
            "transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none",
          )}
        >
          All
        </button>

        {tags.map((tag) => (
          <button
            key={tag}
            data-tag-pill={tag}
            type="button"
            onClick={() => onSelectTag(activeTag === tag ? null : tag)}
            className={cn(
              pillBaseClass,
              "cursor-pointer bg-zinc-200/65 text-zinc-700 dark:bg-muted/70 dark:text-muted-foreground",
              "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-zinc-200 [@media(hover:hover)_and_(pointer:fine)]:hover:text-zinc-950",
              "dark:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted dark:[@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
              "transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none",
            )}
          >
            {tag}
          </button>
        ))}

        {/* Clipped active-state duplicate so pill fill + text color slide in sync */}
        {clipInset && (
          <div
            aria-hidden="true"
            style={{
              clipPath: `inset(0px ${clipInset.right}px 0px ${clipInset.left}px round 9999px)`,
            }}
            className={cn(
              "pointer-events-none absolute inset-0 inline-flex items-center gap-1.5 bg-foreground text-background",
              clipInset.animate &&
                "transition-[clip-path] duration-[220ms] ease-[cubic-bezier(0.77,0,0.175,1)] motion-reduce:transition-none",
            )}
          >
            <span className={pillBaseClass}>All</span>
            {tags.map((tag) => (
              <span key={tag} className={pillBaseClass}>
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
