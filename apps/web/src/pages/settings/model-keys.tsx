import { Plus, Settings2 } from "@repo/ui/icons";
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
import { useState } from "react";
import { ModelKeysDataTable } from "~/components/dashboard/api-keys/model-keys-data-table";
import { ModelKeysDialog } from "~/components/dashboard/api-keys/model-keys-dialog";
import { SettingsPageHeader } from "~/components/settings/settings-page-header";

export default function ModelKeysSettings() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data: aiKeys, isLoading } = trpc.aiKeys.list.useQuery();

  return (
    <div className="w-full max-w-6xl mx-auto px-6 py-8 md:px-10">
      <AnimatedGroup preset="slide-down" className="space-y-6">
        <SettingsPageHeader
          title="Model keys"
          description="Bring your own API keys for AI models (OpenAI, Anthropic, Groq, Gemini)."
          action={
            <Button
              onClick={() => setDialogOpen(true)}
              className="rounded-full px-4"
            >
              <Plus />
              Add Provider Key
            </Button>
          }
        />

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-12 rounded-2xl" />
            <Skeleton className="h-48 rounded-2xl" />
          </div>
        ) : aiKeys && aiKeys.length > 0 ? (
          <ModelKeysDataTable data={aiKeys} />
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Settings2 />
              </EmptyMedia>
              <EmptyTitle>No model keys yet</EmptyTitle>
              <EmptyDescription>
                Add a provider API key to use native LLM features.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </AnimatedGroup>

      <ModelKeysDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}
