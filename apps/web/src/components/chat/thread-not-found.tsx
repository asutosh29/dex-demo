import { Link } from "react-router-dom";
import { Button } from "@repo/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@repo/ui/components/ui/empty";
import { MessageSquareOff } from "@repo/ui/icons";

/** Shown for a thread that doesn't exist or isn't the viewer's. */
export function ThreadNotFound() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 pb-20">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <MessageSquareOff />
          </EmptyMedia>
          <EmptyTitle>Chat not found</EmptyTitle>
          <EmptyDescription>
            This chat doesn&apos;t exist or may have been deleted.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link to="/chat">Start a new chat</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
