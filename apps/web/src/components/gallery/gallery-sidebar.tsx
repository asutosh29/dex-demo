import { memo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from "motion/react";
import { Bookmark, Moon, PanelLeftClose, Sun, X } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { useTheme } from "~/components/providers/theme-provider";
import { FOOTER_KEYCAP_CLASS } from "~/lib/ui-tokens";
import {
  isBookmarkCollectionTitle,
  type GalleryCollection,
  type GallerySubCollection,
} from "./types";

const MAX_VISIBLE_SUBCOLLECTIONS = 6;
const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const DOT_SPRING = { type: "spring" as const, duration: 0.26, bounce: 0 };
const DOT_POP_SPRING = {
  type: "spring" as const,
  stiffness: 520,
  damping: 24,
  mass: 0.65,
};

interface GallerySidebarProps {
  collections: GalleryCollection[];
  activeCollectionId: string | undefined;
  subCollections: GallerySubCollection[];
  activeSubCollectionId: string | null;
  onSelectCollection: (collectionId: string) => void;
  onSelectSubCollection: (subCollectionId: string | null) => void;
  isLoading: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const GallerySidebar = memo(function GallerySidebar({
  collections,
  activeCollectionId,
  subCollections,
  activeSubCollectionId,
  onSelectCollection,
  onSelectSubCollection,
  isLoading,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: GallerySidebarProps) {
  const { theme, setTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [expandedForCollectionId, setExpandedForCollectionId] = useState<
    string | null
  >(null);
  const [collapsedSubsForId, setCollapsedSubsForId] = useState<string | null>(
    null,
  );
  const [heldDotAnchor, setHeldDotAnchor] = useState<{
    collectionId: string | undefined;
    subCollectionId: string | null;
    popOnReveal?: boolean;
  } | null>(null);
  const [shouldPopDot, setShouldPopDot] = useState(false);

  const sharedCollections = collections.filter((c) => c.isShared);
  const bookmarkCollections = collections.filter(
    (c) => !c.isShared && isBookmarkCollectionTitle(c.title),
  );
  const personalCollections = collections.filter(
    (c) => !c.isShared && !isBookmarkCollectionTitle(c.title),
  );

  const showAllSubs = expandedForCollectionId === activeCollectionId;
  const isSubsCollapsed = collapsedSubsForId === activeCollectionId;
  const dotCollectionId = heldDotAnchor
    ? heldDotAnchor.collectionId
    : activeCollectionId;
  const dotSubCollectionId = heldDotAnchor
    ? heldDotAnchor.subCollectionId
    : activeSubCollectionId;

  const handleSelectCollection = (id: string) => {
    const hadOpenSubs =
      !!activeCollectionId && subCollections.length > 0 && !isSubsCollapsed;

    if (id === activeCollectionId) {
      if (subCollections.length > 0) {
        const nextCollapsed = !isSubsCollapsed;
        setCollapsedSubsForId(nextCollapsed ? id : null);
        if (nextCollapsed && activeSubCollectionId) {
          onSelectSubCollection(null);
          if (!prefersReducedMotion) {
            setShouldPopDot(false);
            setHeldDotAnchor({
              collectionId: id,
              subCollectionId: activeSubCollectionId,
              popOnReveal: true,
            });
          } else {
            setHeldDotAnchor(null);
            setShouldPopDot(false);
          }
        } else {
          setHeldDotAnchor(null);
          setShouldPopDot(false);
        }
      } else if (activeSubCollectionId) {
        onSelectSubCollection(null);
        setHeldDotAnchor(null);
        setShouldPopDot(false);
      }
      return;
    }

    setCollapsedSubsForId(null);
    setShouldPopDot(false);
    if (hadOpenSubs && !prefersReducedMotion) {
      setHeldDotAnchor({
        collectionId: activeCollectionId,
        subCollectionId: activeSubCollectionId,
        popOnReveal: true,
      });
    } else {
      setHeldDotAnchor(null);
    }
    onSelectCollection(id);
    onCloseMobile();
  };

  const handleSelectSub = (subId: string) => {
    const nextSubId = activeSubCollectionId === subId ? null : subId;
    setHeldDotAnchor(null);
    setShouldPopDot(false);
    onSelectSubCollection(nextSubId);
    onCloseMobile();
  };

  const handleSubListExitComplete = () => {
    if (heldDotAnchor?.popOnReveal) {
      setShouldPopDot(true);
    }
    setHeldDotAnchor(null);
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const renderSidebarContent = (layoutScope: "desktop" | "mobile") => (
    <LayoutGroup id={`gallery-sidebar-${layoutScope}`}>
      <div className="flex h-full flex-col bg-background">
        {/* Top bar: Brand mark + minimal theme & collapse controls */}
        <div className="flex items-center justify-between px-5 pt-5 pb-6">
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 group"
            title="Back to Dex Dashboard"
          >
            <div className="size-8 rounded-lg bg-foreground text-background flex items-center justify-center shadow-xs transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105">
              <img
                src="/logo.svg"
                alt="Dex"
                className="size-4 invert-0 dark:invert"
              />
            </div>
          </Link>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              title="Toggle theme"
              className="size-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="size-4" strokeWidth={1.75} />
              ) : (
                <Moon className="size-4" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar (Ctrl+B)"
              className="hidden md:flex size-8 rounded-full items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              <PanelLeftClose className="size-4" strokeWidth={1.75} />
            </button>

            {mobileOpen && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close sidebar"
                className="md:hidden size-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
              >
                <X className="size-4" strokeWidth={1.75} />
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
                  dotCollectionId={dotCollectionId}
                  dotSubCollectionId={dotSubCollectionId}
                  isDotExiting={!!heldDotAnchor?.popOnReveal}
                  shouldPopDot={shouldPopDot}
                  subCollections={subCollections}
                  activeSubCollectionId={activeSubCollectionId}
                  isSubsCollapsed={isSubsCollapsed}
                  showAllSubs={showAllSubs}
                  prefersReducedMotion={prefersReducedMotion}
                  onExpandSubs={() =>
                    setExpandedForCollectionId(activeCollectionId ?? null)
                  }
                  onSelectCollection={handleSelectCollection}
                  onSelectSubCollection={handleSelectSub}
                  onSubListExitComplete={handleSubListExitComplete}
                />
              )}

              {personalCollections.length > 0 && (
                <SidebarSection
                  label="Collections"
                  collections={personalCollections}
                  activeCollectionId={activeCollectionId}
                  dotCollectionId={dotCollectionId}
                  dotSubCollectionId={dotSubCollectionId}
                  isDotExiting={!!heldDotAnchor?.popOnReveal}
                  shouldPopDot={shouldPopDot}
                  subCollections={subCollections}
                  activeSubCollectionId={activeSubCollectionId}
                  isSubsCollapsed={isSubsCollapsed}
                  showAllSubs={showAllSubs}
                  prefersReducedMotion={prefersReducedMotion}
                  onExpandSubs={() =>
                    setExpandedForCollectionId(activeCollectionId ?? null)
                  }
                  onSelectCollection={handleSelectCollection}
                  onSelectSubCollection={handleSelectSub}
                  onSubListExitComplete={handleSubListExitComplete}
                />
              )}

              {bookmarkCollections.length > 0 && (
                <SidebarSection
                  label="Saved"
                  collections={bookmarkCollections}
                  activeCollectionId={activeCollectionId}
                  dotCollectionId={dotCollectionId}
                  dotSubCollectionId={dotSubCollectionId}
                  isDotExiting={!!heldDotAnchor?.popOnReveal}
                  shouldPopDot={shouldPopDot}
                  subCollections={subCollections}
                  activeSubCollectionId={activeSubCollectionId}
                  isSubsCollapsed={isSubsCollapsed}
                  showAllSubs={showAllSubs}
                  prefersReducedMotion={prefersReducedMotion}
                  onExpandSubs={() =>
                    setExpandedForCollectionId(activeCollectionId ?? null)
                  }
                  onSelectCollection={handleSelectCollection}
                  onSelectSubCollection={handleSelectSub}
                  onSubListExitComplete={handleSubListExitComplete}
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

        <div className="shrink-0 pt-3 mt-3 border-t border-border/50 flex items-center justify-between gap-2 text-[11px] text-muted-foreground/80 select-none">
          <span>Paste link anywhere</span>
          <span className="inline-flex items-center gap-0.5 shrink-0">
            <kbd className={FOOTER_KEYCAP_CLASS}>{isMac ? "⌘" : "Ctrl"}</kbd>
            <kbd className={FOOTER_KEYCAP_CLASS}>V</kbd>
          </span>
        </div>
      </div>
    </LayoutGroup>
  );

  return (
    <>
      {/* Desktop fixed rail (collapsible) */}
      <aside
        aria-hidden={collapsed}
        className={cn(
          "hidden md:flex md:w-56 md:shrink-0 md:flex-col md:fixed md:inset-y-0 md:left-0 z-30 border-r border-border/50 bg-background",
          "transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
          collapsed
            ? "md:-translate-x-full pointer-events-none"
            : "md:translate-x-0",
        )}
      >
        {renderSidebarContent("desktop")}
      </aside>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-background/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative w-64 max-w-[80vw] h-full border-r border-border bg-background shadow-xl z-10">
            {renderSidebarContent("mobile")}
          </aside>
        </div>
      )}
    </>
  );
});

function ActiveDot({
  prefersReducedMotion,
  popIn = false,
  disableLayout = false,
}: {
  prefersReducedMotion: boolean;
  popIn?: boolean;
  disableLayout?: boolean;
}) {
  const usePop = popIn && !prefersReducedMotion;
  const useLayout = !prefersReducedMotion && !usePop && !disableLayout;

  return (
    <motion.span
      layoutId={useLayout ? "gallery-sidebar-active-dot" : undefined}
      initial={usePop ? { scale: 0.25, opacity: 0 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={
        usePop
          ? DOT_POP_SPRING
          : prefersReducedMotion
            ? { duration: 0.12, ease: EASE_OUT }
            : DOT_SPRING
      }
      className="pointer-events-none absolute -left-3 top-1/2 -translate-y-1/2 size-1.5 rounded-full bg-blue-500"
      aria-hidden="true"
    />
  );
}

function SidebarSection({
  label,
  collections,
  activeCollectionId,
  dotCollectionId,
  dotSubCollectionId,
  isDotExiting,
  shouldPopDot,
  subCollections,
  activeSubCollectionId,
  isSubsCollapsed,
  showAllSubs,
  prefersReducedMotion,
  onExpandSubs,
  onSelectCollection,
  onSelectSubCollection,
  onSubListExitComplete,
  isBookmarkSection = false,
}: {
  label: string;
  collections: GalleryCollection[];
  activeCollectionId: string | undefined;
  dotCollectionId: string | undefined;
  dotSubCollectionId: string | null;
  isDotExiting: boolean;
  shouldPopDot: boolean;
  subCollections: GallerySubCollection[];
  activeSubCollectionId: string | null;
  isSubsCollapsed: boolean;
  showAllSubs: boolean;
  prefersReducedMotion: boolean;
  onExpandSubs: () => void;
  onSelectCollection: (id: string) => void;
  onSelectSubCollection: (subId: string) => void;
  onSubListExitComplete: () => void;
  isBookmarkSection?: boolean;
}) {
  const visibleSubs = showAllSubs
    ? subCollections
    : subCollections.slice(0, MAX_VISIBLE_SUBCOLLECTIONS);
  const hiddenCount = Math.max(
    0,
    subCollections.length - MAX_VISIBLE_SUBCOLLECTIONS,
  );
  const totalVisibleRows =
    visibleSubs.length + (!showAllSubs && hiddenCount > 0 ? 1 : 0);

  return (
    <div>
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground/70 mb-2.5">
        {label}
      </p>
      <ul className="space-y-1.5">
        {collections.map((collection) => {
          const isCollectionActive = collection.id === activeCollectionId;
          const isDotOnRoot =
            collection.id === dotCollectionId && !dotSubCollectionId;
          const showSubList =
            isCollectionActive && subCollections.length > 0 && !isSubsCollapsed;

          return (
            <li key={collection.id}>
              <button
                type="button"
                aria-expanded={
                  isCollectionActive && subCollections.length > 0
                    ? !isSubsCollapsed
                    : undefined
                }
                onClick={() => onSelectCollection(collection.id)}
                className={cn(
                  "relative w-full flex items-center gap-2 py-1 text-left text-[14px] leading-snug transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-ring/60 rounded-sm",
                  isCollectionActive
                    ? "text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {isDotOnRoot && (
                  <ActiveDot
                    prefersReducedMotion={prefersReducedMotion}
                    popIn={shouldPopDot}
                    disableLayout={isDotExiting}
                  />
                )}
                {isBookmarkSection && (
                  <Bookmark
                    className={cn(
                      "size-3.5 shrink-0",
                      isCollectionActive ? "fill-current" : "opacity-70",
                    )}
                  />
                )}
                <span className="truncate">{collection.title}</span>
              </button>

              {/* Expandable / collapsible nested subcollections with subtle stagger */}
              <AnimatePresence
                initial={false}
                onExitComplete={onSubListExitComplete}
              >
                {showSubList && (
                  <motion.ul
                    key={`subs-${collection.id}`}
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { height: 0, opacity: 0 }
                    }
                    animate={
                      prefersReducedMotion
                        ? { opacity: 1 }
                        : { height: "auto", opacity: 1 }
                    }
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { height: 0, opacity: 0 }
                    }
                    transition={{
                      duration: prefersReducedMotion ? 0.12 : 0.2,
                      ease: EASE_OUT,
                    }}
                    className="overflow-hidden pl-4"
                  >
                    <div className="pt-1.5 pb-2 space-y-1.5">
                      {visibleSubs.map((sub, index) => {
                        const isSubActive = activeSubCollectionId === sub.id;
                        const isDotOnSub =
                          collection.id === dotCollectionId &&
                          dotSubCollectionId === sub.id;
                        const enterDelay = prefersReducedMotion
                          ? 0
                          : Math.min(index * 0.03, 0.12);
                        const exitDelay = prefersReducedMotion
                          ? 0
                          : Math.min(
                              (totalVisibleRows - 1 - index) * 0.018,
                              0.08,
                            );

                        return (
                          <motion.li
                            key={sub.id}
                            initial={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : {
                                    opacity: 0,
                                    transform: "translateY(-4px)",
                                  }
                            }
                            animate={{
                              opacity: 1,
                              transform: "translateY(0px)",
                              transition: {
                                duration: prefersReducedMotion ? 0.12 : 0.18,
                                delay: enterDelay,
                                ease: EASE_OUT,
                              },
                            }}
                            exit={
                              prefersReducedMotion
                                ? {
                                    opacity: 0,
                                    transition: { duration: 0.1 },
                                  }
                                : {
                                    opacity: 0,
                                    transform: "translateY(-4px)",
                                    transition: {
                                      duration: 0.13,
                                      delay: exitDelay,
                                      ease: EASE_OUT,
                                    },
                                  }
                            }
                          >
                            <button
                              type="button"
                              onClick={() => onSelectSubCollection(sub.id)}
                              className={cn(
                                "relative w-full flex items-center gap-2 py-0.5 text-left text-[13.5px] leading-snug transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-ring/60 rounded-sm",
                                isSubActive
                                  ? "text-foreground font-medium"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {isDotOnSub && (
                                <ActiveDot
                                  prefersReducedMotion={prefersReducedMotion}
                                  disableLayout={isDotExiting}
                                />
                              )}
                              <span className="truncate">{sub.title}</span>
                            </button>
                          </motion.li>
                        );
                      })}

                      {!showAllSubs && hiddenCount > 0 && (
                        <motion.li
                          initial={
                            prefersReducedMotion
                              ? { opacity: 0 }
                              : {
                                  opacity: 0,
                                  transform: "translateY(-4px)",
                                }
                          }
                          animate={{
                            opacity: 1,
                            transform: "translateY(0px)",
                            transition: {
                              duration: prefersReducedMotion ? 0.12 : 0.18,
                              delay: prefersReducedMotion
                                ? 0
                                : Math.min(visibleSubs.length * 0.03, 0.12),
                              ease: EASE_OUT,
                            },
                          }}
                          exit={
                            prefersReducedMotion
                              ? { opacity: 0, transition: { duration: 0.1 } }
                              : {
                                  opacity: 0,
                                  transform: "translateY(-4px)",
                                  transition: {
                                    duration: 0.12,
                                    ease: EASE_OUT,
                                  },
                                }
                          }
                        >
                          <button
                            type="button"
                            onClick={onExpandSubs}
                            className="py-0.5 text-left text-[13px] text-muted-foreground/80 hover:text-foreground transition-colors duration-150 cursor-pointer"
                          >
                            {hiddenCount} more...
                          </button>
                        </motion.li>
                      )}
                    </div>
                  </motion.ul>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
