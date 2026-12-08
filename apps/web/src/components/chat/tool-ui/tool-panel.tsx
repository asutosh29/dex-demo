import { useState, type ReactNode } from "react";
import { cn } from "@repo/ui/lib/utils";

/** The rounded box a tool line opens into. Scrolls inside a fixed height. */
export function ToolPanel({
  header,
  children,
  raw,
  className,
}: {
  /** A thin strip above the body, e.g. `Searched for "query"`. */
  header?: ReactNode;
  children?: ReactNode;
  /** The raw input/output, shown behind a small toggle for debugging. */
  raw?: unknown;
  className?: string;
}) {
  const [showRaw, setShowRaw] = useState(false);

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl ring-1 ring-black/6 dark:ring-white/10 bg-zinc-200/35 dark:bg-muted/40 text-sm",
        className,
      )}
    >
      {(header || raw !== undefined) && (
        <div className="flex h-8 items-center gap-1 border-b border-border/50 px-3 text-xs">
          <div className="flex min-w-0 flex-1 items-center gap-1">{header}</div>
          {raw !== undefined && (
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="shrink-0 rounded-full px-2 py-0.5 text-muted-foreground/75 transition-colors hover:bg-muted/80 hover:text-foreground cursor-pointer"
            >
              {showRaw ? "Pretty" : "Raw"}
            </button>
          )}
        </div>
      )}
      <div className="max-h-56 overflow-y-auto bg-background/70">
        {showRaw ? (
          <pre className="m-0 overflow-x-auto p-3 font-mono text-xs leading-relaxed whitespace-pre text-foreground/85">
            {JSON.stringify(raw, null, 2)}
          </pre>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

/** "Searched for" + the query, for a panel header. */
export function PanelQuery({ label, query }: { label: string; query: string }) {
  return (
    <>
      <span className="shrink-0 font-medium text-foreground">{label}</span>
      <span className="truncate text-muted-foreground">“{query}”</span>
    </>
  );
}

/** A list of rows inside a panel. */
export function ToolRows({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-0.5 p-1">{children}</div>;
}

/** One result in a panel: icon, title, and a muted detail on the right. */
export function ToolRow({
  icon,
  title,
  meta,
  description,
  onClick,
}: {
  icon?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  description?: ReactNode;
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left",
        onClick
          ? "cursor-pointer transition-colors hover:bg-zinc-200/55 dark:hover:bg-muted/70"
          : "cursor-default",
      )}
    >
      {icon && (
        <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5 [&>img]:size-3.5 [&>img]:rounded-sm">
          {icon}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-foreground">{title}</span>
        {description && (
          <span className="line-clamp-2 text-xs text-muted-foreground">
            {description}
          </span>
        )}
      </span>
      {meta && (
        <span className="mt-0.5 shrink-0 text-xs whitespace-nowrap text-muted-foreground">
          {meta}
        </span>
      )}
    </Comp>
  );
}

/** Plain text in a panel, e.g. the start of a fetched page. */
export function ToolText({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 p-3 text-xs leading-relaxed whitespace-pre-line text-muted-foreground">
      {children}
    </p>
  );
}
