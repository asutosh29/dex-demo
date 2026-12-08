import { useState, useEffect, cloneElement, isValidElement } from "react";
import { Plus, Loader, X } from "@repo/ui/icons";
import { useCollectionStore } from "@/lib/stores/collection-store";

interface CreateCollectionProps {
  onSuccess?: (collectionId: string) => void;
  children?:
    React.ReactNode | ((props: { onClick: () => void }) => React.ReactNode);
  defaultTitle?: string;
  defaultExpanded?: boolean;
  placeholder?: string;
  asChild?: boolean;
}

export const CreateCollection = ({
  onSuccess,
  children,
  defaultTitle = "",
  defaultExpanded = false,
  placeholder = "Collection name",
  asChild = false,
}: CreateCollectionProps) => {
  const [showCreateModal, setShowCreateModal] = useState(defaultExpanded);
  const [newCollectionTitle, setNewCollectionTitle] = useState(defaultTitle);
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);

  useEffect(() => {
    if (defaultTitle) {
      setNewCollectionTitle(defaultTitle);
    }
  }, [defaultTitle]);

  const handleCreateCollection = async () => {
    if (!newCollectionTitle.trim()) return;

    setIsCreatingCollection(true);
    try {
      browser.runtime.sendMessage(
        {
          type: "CREATE_COLLECTION",
          title: newCollectionTitle,
        },
        (response) => {
          if (response?.ok) {
            useCollectionStore.getState().addCollection(response.data);
            const collectionId = response.data.id;
            setNewCollectionTitle("");
            setShowCreateModal(false);
            onSuccess?.(collectionId);
          } else {
            console.error("Failed to create collection:", response?.error);
          }
          setIsCreatingCollection(false);
        },
      );
    } catch (err) {
      console.error("Error creating collection:", err);
      setIsCreatingCollection(false);
    }
  };

  if (showCreateModal) {
    return (
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          placeholder={placeholder}
          value={newCollectionTitle}
          onChange={(e) => setNewCollectionTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleCreateCollection();
            }
          }}
          autoFocus
          className="flex-1 min-w-0 h-8 rounded-full bg-zinc-200/65 dark:bg-muted/70 px-3 text-xs text-foreground placeholder:text-muted-foreground outline-none"
        />
        <button
          type="button"
          onClick={() => {
            setShowCreateModal(false);
            setNewCollectionTitle(defaultTitle);
          }}
          aria-label="Cancel"
          className="size-8 rounded-full inline-flex items-center justify-center bg-zinc-200/65 hover:bg-zinc-200 dark:bg-muted/70 dark:hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
        >
          <X className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={handleCreateCollection}
          disabled={!newCollectionTitle.trim() || isCreatingCollection}
          aria-label="Create collection"
          className="size-8 rounded-full inline-flex items-center justify-center bg-foreground text-background hover:bg-foreground/90 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
        >
          {isCreatingCollection ? (
            <Loader className="animate-spin size-3.5" />
          ) : (
            <Plus className="size-3.5" />
          )}
        </button>
      </div>
    );
  }

  const handleClick = () => setShowCreateModal(true);

  if (asChild && isValidElement(children)) {
    const childProps = children.props as {
      onClick?: (e: React.MouseEvent) => void;
    };
    return cloneElement(
      children as React.ReactElement<{
        onClick?: (e: React.MouseEvent) => void;
      }>,
      {
        onClick: (e: React.MouseEvent) => {
          childProps?.onClick?.(e);
          handleClick();
        },
      },
    );
  }

  if (typeof children === "function") {
    return <>{children({ onClick: handleClick })}</>;
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="w-full inline-flex items-center justify-center gap-1.5 rounded-full h-8 px-3 text-xs font-medium bg-zinc-200/65 hover:bg-zinc-200 dark:bg-muted/70 dark:hover:bg-muted text-foreground transition-colors cursor-pointer"
    >
      <Plus className="size-3.5" />
      <span>Create New Collection</span>
    </button>
  );
};
