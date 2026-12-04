import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "@repo/ui/icons";
import { Shimmer } from "@repo/ui/components/ai-elements/shimmer";
import { cn } from "@repo/ui/lib/utils";

export type ToolLineState = "running" | "done" | "interrupted" | "error";

/**
 * One tool call as a single quiet line: a title that says what happened,
 * an optional subtitle with the key inputs, and a chevron that opens the
 * details underneath. Collapsed by default.
 */
export function ToolLine({
  state,
  title,
  subtitle,
  icon,
  children,
  defaultOpen = false,
  openWhileRunning = false,
  onOpenChange,
  className,
  tool,
}: {
  state: ToolLineState;
  /** "Searching…" while running, "Found 3 items" when done. */
  title: string;
  /** Key inputs, e.g. `"agent frameworks"` or `# Research`. */
  subtitle?: ReactNode;
  icon?: ReactNode;
  /** The details panel. Without it the line doesn't expand. */
  children?: ReactNode;
  defaultOpen?: boolean;
  /** Let it open before it finishes, e.g. a group whose calls are still coming. */
  openWhileRunning?: boolean;
  /** Called when the reader opens or closes it. */
  onOpenChange?: (open: boolean) => void;
  className?: string;
  /** The tool's name, as a hook for the onboarding tour. */
  tool?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const expandable = (state !== "running" || openWhileRunning) && !!children;

  const toggle = () => {
    if (!expandable) return;
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  };

  return (
    <div data-tool={tool} className={cn("flex w-full flex-col", className)}>
      <button
        type="button"
        onClick={toggle}
        disabled={!expandable}
        aria-expanded={expandable ? open : undefined}
        className={cn(
          "group flex max-w-full items-center gap-1.5 text-left text-sm select-none",
          expandable ? "cursor-pointer" : "cursor-default",
        )}
      >
        {icon && (
          <span
            className={cn(
              "flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5",
              state === "error" && "text-destructive/80",
            )}
          >
            {icon}
          </span>
        )}
        <span
          className={cn(
            "shrink-0 font-[450] whitespace-nowrap text-muted-foreground transition-colors",
            expandable && "group-hover:text-foreground",
            state === "error" && "text-destructive/90",
          )}
        >
          {state === "running" ? (
            <Shimmer as="span" duration={1.2}>
              {title}
            </Shimmer>
          ) : (
            title
          )}
        </span>
        {subtitle && (
          <span className="min-w-0 truncate text-muted-foreground/60">
            {subtitle}
          </span>
        )}
        {expandable && (
          <ChevronRight
            className={cn(
              "size-3 shrink-0 text-muted-foreground transition-transform duration-150 ease-out",
              open && "rotate-90",
            )}
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {expandable && open && (
          <motion.div
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.25, 0.1, 0.25, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
