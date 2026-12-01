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
import { FolderX } from "@repo/ui/icons";

/** Shown for a collection that doesn't exist or isn't the viewer's. */
export function CollectionNotFound() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-20">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FolderX />
          </EmptyMedia>
          <EmptyTitle>Collection not found</EmptyTitle>
          <EmptyDescription>
            This collection doesn&apos;t exist or you don&apos;t have access to
            it.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link to="/dashboard">Back to collections</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
