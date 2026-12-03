import { useEffect, useRef } from "react";
import { BookmarkPlus, Loader } from "@repo/ui/icons";
import { Input } from "@repo/ui/components/ui/input";
import { Kbd } from "@repo/ui/components/ui/kbd";
import { MOCK_SAVE } from "./seed";

export type SaveState = "hidden" | "ready" | "saving" | "saved";

/**
 * A stand-in for the collection page's add-link box, pre-filled with a
 * link. Enter runs a fake save that takes a couple of seconds.
 */
export function AddLinkBar({
  state,
  onSave,
  onSaved,
}: {
  state: "ready" | "saving";
  onSave: () => void;
  onSaved: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Re-renders mid-save shouldn't restart the timer.
  const savedRef = useRef(onSaved);
  useEffect(() => {
    savedRef.current = onSaved;
  });

  useEffect(() => {
    if (state === "ready") inputRef.current?.focus();
    if (state !== "saving") return;
    const t = setTimeout(() => savedRef.current(), 1800);
    return () => clearTimeout(t);
  }, [state]);

  return (
    <form
      data-tour="add-link"
      onSubmit={(e) => {
        e.preventDefault();
        if (state === "ready") onSave();
      }}
      className="relative rounded-lg"
    >
      {state === "saving" ? (
        <Loader className="absolute top-1/2 left-3 size-5 -translate-y-1/2 animate-spin text-muted-foreground" />
      ) : (
        <BookmarkPlus className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
      )}
      <Input
        ref={inputRef}
        readOnly
        disabled={state === "saving"}
        value={MOCK_SAVE.url}
        className="h-12 bg-transparent pr-10 pl-10 text-lg"
      />
      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1">
        <Kbd>{state === "saving" ? "Reading…" : "Enter ↵"}</Kbd>
      </div>
    </form>
  );
}
