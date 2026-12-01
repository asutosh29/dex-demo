import { memo, useCallback, useMemo, useState } from "react";

import { useDroppable } from "@dnd-kit/core";
import { Button } from "@repo/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/components/ui/dialog";
import { Input } from "@repo/ui/components/ui/input";
import { Check, Hash, LayoutGrid, List, Plus } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { useCollection } from "./collection-context";
import { useViewModeStore } from "~/lib/stores/view-mode-store";
import { trpc, type RouterOutputs } from "~/lib/trpc";

type SubCollection = RouterOutputs["collections"]["getSubCollections"][number];

const SubCollectionChip = memo(function SubCollectionChip({
  sub,
  isActive,
  onSelect,
}: {
  sub: SubCollection;
  isActive: boolean;
  onSelect: (id: string) => void;
}) {
  const droppableData = useMemo(
    () => ({ type: "collection" as const, collection: sub }),
    [sub],
  );

  const { setNodeRef, isOver } = useDroppable({
    id: `chip:${sub.id}`,
    data: droppableData,
  });

  const handleClick = useCallback(() => onSelect(sub.id), [onSelect, sub.id]);

  return (
    <Button
      ref={setNodeRef}
      variant={isActive ? "default" : "secondary"}
      effect="pop"
      onClick={handleClick}
      title={sub.title}
      className={cn(
        "shrink-0 transition-colors min-w-20 max-w-64",
        isOver && "ring-2 ring-primary",
      )}
    >
      {isActive ? (
        <Check className="h-3.5 w-3.5" />
      ) : (
        <Hash className="h-3.5 w-3.5" />
      )}
      <span className="truncate">{sub.title}</span>
    </Button>
  );
});

export function CollectionFilters() {
  return (
    <div className="flex items-center gap-4">
      <div className="flex-1 min-w-0">
        <SubCollectionsView />
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <FilterTabs />
        <ViewModes />
      </div>
    </div>
  );
}

const FilterTabs = () => {
  const {
    state: { filter, filteredItems },
    actions: { setFilter },
  } = useCollection();

  return (
    <div className="flex gap-1">
      <Button
        variant={filter === "link" ? "secondary" : "ghost"}
        size="sm"
        onClick={() => setFilter("link")}
        className="rounded-full transition-all duration-200 w-fit"
      >
        Links
        {filter === "link" && (
          <span className="text-muted-foreground ml-1">
            {filteredItems.length}
          </span>
        )}
      </Button>
      <Button
        variant={filter === "note" ? "secondary" : "ghost"}
        size="sm"
        onClick={() => setFilter("note")}
        className="rounded-full"
      >
        Notes
        {filter === "note" && (
          <span className="text-muted-foreground ml-1">
            {filteredItems.length}
          </span>
        )}
      </Button>
    </div>
  );
};

const ViewModes = () => {
  const { viewMode, setViewMode } = useViewModeStore();

  return (
    <div className="flex gap-1 border rounded-md p-1">
      <Button
        variant={viewMode === "grid" ? "secondary" : "ghost"}
        size="icon-sm"
        onClick={() => setViewMode("grid")}
        className="size-7"
      >
        <LayoutGrid className="h-4 w-4" />
      </Button>
      <Button
        variant={viewMode === "list" ? "secondary" : "ghost"}
        size="icon-sm"
        onClick={() => setViewMode("list")}
        className="size-7"
      >
        <List className="h-4 w-4" />
      </Button>
    </div>
  );
};

const SubCollectionsView = () => {
  const {
    state: { collection, activeSubCollection },
    actions: { setActiveSubCollection },
  } = useCollection();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [newSubCollectionTitle, setNewSubCollectionTitle] = useState("");
  const [overflow, setOverflow] = useState({ left: false, right: false });

  const handleSelectSubCollection = useCallback(
    (id: string) => {
      setActiveSubCollection((prev) => (prev === id ? null : id));
    },
    [setActiveSubCollection],
  );

  // Sub-collections can only exist on root collections — skip if this is already a child
  const isSubCollection = !!collection?.parentId;

  const { data: subCollections } = trpc.collections.getSubCollections.useQuery(
    {
      parentId: collection?.id as string,
    },
    {
      enabled: !!collection && !isSubCollection,
    },
  );

  const utils = trpc.useUtils();

  const { mutate: createSubCollection, isPending: isCreatingSubCollection } =
    trpc.collections.create.useMutation({
      onSuccess: () => {
        utils.collections.getSubCollections.invalidate({
          parentId: collection?.id as string,
        });
        setNewSubCollectionTitle("");
        setIsCreateDialogOpen(false);
      },
      onError: (error) => {
        console.error("Failed to create sub-collection:", error);
      },
    });

  const handleCreateSubCollection = () => {
    if (!collection?.id || !newSubCollectionTitle.trim()) {
      return;
    }

    createSubCollection({
      title: newSubCollectionTitle,
      parentId: collection.id,
    });
  };

  // Which edges have chips hidden behind them, so we only fade those.
  const updateOverflow = useCallback((element: HTMLElement) => {
    const { scrollLeft, scrollWidth, clientWidth } = element;
    const left = scrollLeft > 1;
    const right = scrollLeft + clientWidth < scrollWidth - 1;
    setOverflow((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    );
  }, []);

  // Callback ref: runs whenever the row element mounts, even if it appears
  // after the first render (e.g. once the collection finishes loading).
  const scrollRowRef = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      updateOverflow(element);
      const observer = new ResizeObserver(() => updateOverflow(element));
      observer.observe(element);
      return () => observer.disconnect();
    },
    [updateOverflow],
  );

  if (!collection || isSubCollection) {
    return null;
  }

  return (
    <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
      <div className="flex min-w-0 items-center gap-2">
        {subCollections && subCollections.length > 0 && (
          <div
            ref={scrollRowRef}
            onScroll={(e) => updateOverflow(e.currentTarget)}
            className={cn(
              "flex min-w-0 overflow-x-auto items-center gap-2 no-scrollbar py-1",
              overflow.left &&
                overflow.right &&
                "mask-[linear-gradient(to_right,transparent,black_48px,black_calc(100%-48px),transparent)]",
              overflow.left &&
                !overflow.right &&
                "mask-[linear-gradient(to_right,transparent,black_48px)]",
              !overflow.left &&
                overflow.right &&
                "mask-[linear-gradient(to_right,black_calc(100%-48px),transparent)]",
            )}
          >
            {subCollections?.map((sub) => (
              <SubCollectionChip
                key={sub.id}
                sub={sub}
                isActive={activeSubCollection === sub.id}
                onSelect={handleSelectSubCollection}
              />
            ))}
          </div>
        )}

        <DialogTrigger asChild>
          {subCollections && subCollections.length > 0 ? (
            <Button
              variant="secondary"
              className="rounded-full shrink-0"
              size="icon-sm"
            >
              <Plus />
            </Button>
          ) : (
            <Button variant="secondary" className="rounded-full shrink-0">
              <Plus />
              Create Sub-Collection
            </Button>
          )}
        </DialogTrigger>
      </div>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Sub-Collection</DialogTitle>
          <DialogDescription>
            Add a new sub-collection inside {collection.title}
          </DialogDescription>
        </DialogHeader>
        <Input
          placeholder="Sub-collection title"
          value={newSubCollectionTitle}
          onChange={(e) => setNewSubCollectionTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleCreateSubCollection();
            }
          }}
        />
        <DialogFooter>
          <Button
            onClick={handleCreateSubCollection}
            disabled={isCreatingSubCollection}
          >
            {isCreatingSubCollection ? "Creating..." : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
