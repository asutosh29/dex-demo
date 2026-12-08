import { motion, useReducedMotion } from "motion/react";
import { Bookmark } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const POP_SPRING = { type: "spring" as const, duration: 0.32, bounce: 0.35 };

interface AnimatedBookmarkIconProps {
  isBookmarked: boolean;
  /** Increment on user toggle to trigger the pop only on interaction, never on mount. */
  popTrigger: number;
  className?: string;
  strokeWidth?: number;
}

export function AnimatedBookmarkIcon({
  isBookmarked,
  popTrigger,
  className,
  strokeWidth,
}: AnimatedBookmarkIconProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const shouldPop = isBookmarked && popTrigger > 0 && !prefersReducedMotion;

  return (
    <motion.span
      key={shouldPop ? `pop-${popTrigger}` : "idle"}
      initial={shouldPop ? { scale: 0.78 } : false}
      animate={{ scale: 1 }}
      transition={shouldPop ? POP_SPRING : { duration: 0.15, ease: EASE_OUT }}
      className="inline-flex items-center justify-center"
    >
      <Bookmark
        strokeWidth={strokeWidth}
        className={cn(
          "transition-[fill,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
          isBookmarked && "fill-current",
          className,
        )}
      />
    </motion.span>
  );
}
