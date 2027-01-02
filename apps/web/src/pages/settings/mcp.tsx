import { Key, Plus } from "@repo/ui/icons";
import { Button } from "@repo/ui/components/ui/button";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from "@repo/ui/components/ui/empty";
import { AnimatedGroup } from "@repo/ui/components/ui/animated-group";
import { trpc } from "~/lib/trpc";
import { useState, lazy, Suspense } from "react";
import { ApiKeysDataTable } from "~/components/dashboard/api-keys/api-keys-data-table";
import { ApiKeyModesPopover } from "~/components/dashboard/api-keys/api-key-modes-popover";
import { SettingsPageHeader } from "~/components/settings/settings-page-header";
import { McpConnectionsSection } from "~/components/settings/mcp-connections-section";

const CreateApiKeyDialog = lazy(() =>
  import("~/components/dashboard/api-keys/create-api-key-dialog").then((m) => ({
    default: m.CreateApiKeyDialog,
  })),
);

export default function McpSettings() {
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const { data: apiKeys, isLoading } = trpc.apiKeys.list.useQuery();

  return (
    <div className="w-full max-w-6xl mx-auto px-6 py-8 md:px-10">
      <AnimatedGroup preset="slide-down" className="space-y-6">
        <SettingsPageHeader
          title="MCP"
          description="Connect MCP clients with OAuth or API keys and manage their access to your collections."
          info={<ApiKeyModesPopover />}
          action={
            <Button onClick={() => setCreateDialogOpen(true)}>
              <Plus />
              Create Key
            </Button>
          }
        />

        <McpConnectionsSection />

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-12" />
            <Skeleton className="h-48" />
          </div>
        ) : apiKeys && apiKeys.length > 0 ? (
          <ApiKeysDataTable data={apiKeys} />
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Key />
              </EmptyMedia>
              <EmptyTitle>No API keys yet</EmptyTitle>
              <EmptyDescription>
                Create your first API key to access your collections via MCP
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </AnimatedGroup>

      <Suspense fallback={null}>
        <CreateApiKeyDialog
          open={createDialogOpen}
          onOpenChange={setCreateDialogOpen}
        />
      </Suspense>
    </div>
  );
}
