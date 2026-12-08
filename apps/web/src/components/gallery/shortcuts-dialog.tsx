import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import { cn } from "@repo/ui/lib/utils";
import { DIALOG_SURFACE, KEYCAP_CLASS } from "~/lib/ui-tokens";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const MOD = isMac ? "⌘" : "Ctrl";

interface ShortcutItem {
  label: string;
  keys: string[];
}

const SHORTCUT_GROUPS: { title: string; items: ShortcutItem[] }[] = [
  {
    title: "Navigation",
    items: [
      { label: "Command palette & search", keys: [MOD, "K"] },
      { label: "Toggle sidebar", keys: [MOD, "B"] },
      { label: "Open Gallery", keys: ["G"] },
      { label: "Keyboard shortcuts", keys: ["?"] },
    ],
  },
  {
    title: "Gallery & Items",
    items: [
      { label: "Paste URL anywhere to save", keys: [MOD, "V"] },
      { label: "Set columns directly", keys: [MOD, "⇧", "1–7"] },
      { label: "More / fewer columns", keys: [MOD, "⇧", "+", "-"] },
      { label: "Reset columns to auto", keys: [MOD, "⇧", "0"] },
      { label: "Clear all filters", keys: ["X"] },
      { label: "Previous / next item", keys: ["←", "→"] },
      { label: "Close overlay or modal", keys: ["Esc"] },
    ],
  },
];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return !!target.closest('[contenteditable="true"], [role="textbox"]');
}

export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== "?") return;
      if (isEditableTarget(e.target)) return;

      // If another dialog is open (not ours), don't stack on top of it
      const openDialog = document.querySelector(
        '[role="dialog"][data-state="open"]',
      );
      if (openDialog && !open) return;

      e.preventDefault();
      setOpen((prev) => !prev);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className={cn("p-0 gap-0 overflow-hidden sm:max-w-md", DIALOG_SURFACE)}
      >
        <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/50">
          <DialogTitle className="text-[15px] font-semibold tracking-tight">
            Keyboard Shortcuts
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Navigate and save links faster across Dex.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <p className="text-[11px] font-medium text-muted-foreground/80">
                {group.title}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-4 py-1.5 text-[13px]"
                  >
                    <span className="text-foreground/90">{item.label}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {item.keys.map((key) => (
                        <kbd key={key} className={KEYCAP_CLASS}>
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
