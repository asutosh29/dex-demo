import { useState, useRef, useEffect } from "react";
import { CornerDownLeft, Link2, Loader2 } from "@repo/ui/icons";
import { toast } from "@repo/ui/components/ui/sonner";
import { cn } from "@repo/ui/lib/utils";
import { KEYCAP_CLASS } from "~/lib/ui-tokens";
import { useCollection } from "./collection-context";
import { trpc } from "~/lib/trpc";

export function CollectionAddItemForm() {
  const {
    meta: { collectionId },
    actions: { refetch },
  } = useCollection();

  const [url, setUrl] = useState("");
  const [addingItem, setAddingItem] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const utils = trpc.useUtils();
  const { mutate: createItem } = trpc.items.create.useMutation();

  // Keyboard shortcut: Press 'Shift+A' to focus input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "A" && !e.metaKey && !e.ctrlKey) {
        const target = e.target as HTMLElement;
        if (
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable
        ) {
          return;
        }
        if (document.querySelector('[role="dialog"][data-state="open"]')) {
          return;
        }
        e.preventDefault();
        inputRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!url.trim()) return;

    const loadingToast = toast.loading("Adding item...");
    setAddingItem(true);

    createItem(
      { url: url.trim(), collectionId },
      {
        onSuccess: async () => {
          await Promise.all([
            refetch(),
            utils.collections.getUserCollections.invalidate(),
            utils.collections.getCollectionsAndItemsCount.invalidate(),
            utils.items.getRecents.invalidate(),
          ]);
          toast.dismiss(loadingToast);
          toast.success("Item added successfully!");
          setUrl("");
          setAddingItem(false);
        },
        onError: (error) => {
          console.log(error);
          toast.dismiss(loadingToast);
          setAddingItem(false);
        },
      },
    );
  };

  const hasText = url.trim().length > 0;

  return (
    <form onSubmit={handleSubmit}>
      <div
        className={cn(
          "relative flex h-12 items-center gap-2.5 rounded-2xl px-4 transition-all duration-150",
          "bg-zinc-200/45 hover:bg-zinc-200/65 dark:bg-muted/45 dark:hover:bg-muted/65",
          "ring-1 ring-inset ring-black/6 dark:ring-white/10 focus-within:bg-background focus-within:ring-foreground/25 dark:focus-within:bg-muted/60",
          addingItem && "opacity-75",
        )}
      >
        {addingItem ? (
          <Loader2 className="size-4 shrink-0 text-muted-foreground animate-spin" />
        ) : (
          <Link2 className="size-4 shrink-0 text-muted-foreground" />
        )}

        <input
          ref={inputRef}
          type="url"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="done"
          disabled={addingItem}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste a link to save..."
          className="h-full w-full bg-transparent text-base sm:text-sm text-foreground placeholder:text-muted-foreground outline-none"
        />

        {hasText ? (
          <button
            type="submit"
            disabled={addingItem}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-foreground text-background hover:opacity-90 active:scale-[0.97] h-7 px-3 text-xs font-medium transition-all cursor-pointer disabled:opacity-50"
          >
            <span>{addingItem ? "Saving..." : "Save"}</span>
            {!addingItem && <CornerDownLeft className="size-3 opacity-75" />}
          </button>
        ) : (
          <span className="hidden sm:inline-flex items-center gap-1 shrink-0">
            <kbd className={KEYCAP_CLASS}>Shift</kbd>
            <kbd className={KEYCAP_CLASS}>A</kbd>
          </span>
        )}
      </div>
    </form>
  );
}
