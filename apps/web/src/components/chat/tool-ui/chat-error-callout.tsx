import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Button } from "@repo/ui/components/ui/button";

/**
 * Why the last run failed, as a short title and one plain sentence, with a
 * way to try again. Replaces the bare error line at the end of the chat.
 */
export function ChatErrorCallout({
  title,
  description,
  onRetry,
  action,
}: {
  title: string;
  description: string;
  onRetry?: () => void;
  /** Something other than retrying, e.g. a link to add a key. */
  action?: ReactNode;
}) {
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="text-sm text-muted-foreground">{description}</span>
      </div>
      {(onRetry || action) && (
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {onRetry && (
            <Button size="sm" variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )}
        </div>
      )}
    </motion.div>
  );
}
