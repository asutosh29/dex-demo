import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/ui/components/ui/popover";
import { InboxProvider, useInboxContext } from "./inbox-context";
import { InboxHeader } from "./inbox-header";
import { InboxList } from "./inbox-list";
import { Inbox } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { CONTROL_SURFACE, POPOVER_SURFACE } from "~/lib/ui-tokens";

function InboxPopover() {
  const { state, actions, meta } = useInboxContext();
  const { unreadCount } = meta;
  const ariaLabel = unreadCount > 0 ? `Inbox, ${unreadCount} unread` : "Inbox";
  const displayCount = unreadCount > 99 ? "99+" : unreadCount;

  return (
    <Popover open={state.isOpen} onOpenChange={actions.setIsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className={cn(
            "relative size-8 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer",
            CONTROL_SURFACE,
          )}
        >
          <Inbox className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-foreground text-background flex items-center justify-center text-[10px] font-semibold leading-none">
              {displayCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className={cn("w-80 p-0 overflow-hidden", POPOVER_SURFACE)}
        align="end"
        sideOffset={6}
      >
        <InboxHeader />
        <InboxList />
      </PopoverContent>
    </Popover>
  );
}

export function InboxButton() {
  return (
    <InboxProvider>
      <InboxPopover />
    </InboxProvider>
  );
}
