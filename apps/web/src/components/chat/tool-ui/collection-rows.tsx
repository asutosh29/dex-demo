import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, ChevronRight, Hash } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { ToolRows } from "./tool-panel";

/** A collection as the viewCollections tool returns it. */
export type ListedCollection = {
  id: string;
  title: string;
  parentId: string | null;
};

type Branch = { root: ListedCollection; subs: ListedCollection[] };

/**
 * The tool's flat list as a tree: top-level collections in the order
 * returned, each with the sub-collections whose parent it is. Collections
 * nest one level deep, so two levels cover it. A sub-collection whose
 * parent isn't listed (shared with you on its own) is a row of its own.
 */
export function collectionTree(collections: ListedCollection[]): Branch[] {
  const listed = new Set(collections.map((c) => c.id));
  return collections
    .filter((c) => !c.parentId || !listed.has(c.parentId))
    .map((root) => ({
      root,
      subs: collections.filter((c) => c.parentId === root.id),
    }));
}

/** "Viewed 3 collections" counts the rows; sub-collections are the rest. */
export function collectionCounts(collections: ListedCollection[]) {
  const rows = collectionTree(collections).length;
  return { rows, subs: collections.length - rows };
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const collectionPath = (id: string) => `/dashboard/${id}`;
const subPath = (sub: ListedCollection) =>
  `/dashboard/${sub.parentId}?sub=${sub.id}`;

/** Sub-collections as indented links under a guide line, like the sidebar. */
function SubTree({ subs }: { subs: ListedCollection[] }) {
  return (
    <div className="ml-4 flex flex-col border-l pl-2">
      {subs.map((sub) => (
        <Link
          key={sub.id}
          to={subPath(sub)}
          title={sub.title}
          className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Hash className="size-3 shrink-0" />
          <span className="truncate">{sub.title}</span>
        </Link>
      ))}
    </div>
  );
}

const ICON =
  "mt-0.5 flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5";
const ROW =
  "group/row flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted";

/** Title with the sub-collection count on the line below. */
function RowText({ root, subs }: Branch) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-foreground" title={root.title}>
        {root.title}
      </span>
      {subs.length > 0 && (
        <span className="text-xs text-muted-foreground">
          {plural(subs.length, "sub-collection")}
        </span>
      )}
    </span>
  );
}

/**
 * One collection. With sub-collections, the row opens them as a tree and,
 * on hover, an arrow beside the chevron opens the collection itself.
 * Without them, the row opens the collection.
 */
function CollectionRow({ root, subs }: Branch) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  if (!subs.length) {
    return (
      <Link
        to={root.parentId ? subPath(root) : collectionPath(root.id)}
        className={ROW}
      >
        <span className={ICON}>
          <Hash />
        </span>
        <RowText root={root} subs={subs} />
      </Link>
    );
  }

  return (
    <div className="flex flex-col">
      {/* The row is a click target; the chevron is its keyboard control. */}
      <div
        onClick={() => setOpen((v) => !v)}
        className={cn(ROW, "cursor-pointer")}
      >
        <span className={ICON}>
          <Hash />
        </span>
        <RowText root={root} subs={subs} />
        <span className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            aria-label={`Open ${root.title}`}
            title={`Open ${root.title}`}
            onClick={(e) => {
              e.stopPropagation();
              navigate(collectionPath(root.id));
            }}
            className="flex size-5 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:bg-background hover:text-foreground focus-visible:opacity-100"
          >
            <ArrowUpRight className="size-3.5" />
          </button>
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? "Hide sub-collections" : "Show sub-collections"}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((v) => !v);
            }}
            className="flex size-5 items-center justify-center rounded"
          >
            <ChevronRight
              className={cn(
                "size-3 text-muted-foreground transition-transform duration-150",
                open && "rotate-90",
              )}
            />
          </button>
        </span>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.25, 0.1, 0.25, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-0.5 pb-1">
              <SubTree subs={subs} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The collections a viewCollections call listed, as collapsible rows. */
export function CollectionRows({
  collections,
}: {
  collections: ListedCollection[];
}) {
  return (
    <ToolRows>
      {collectionTree(collections).map((branch) => (
        <CollectionRow key={branch.root.id} {...branch} />
      ))}
    </ToolRows>
  );
}
