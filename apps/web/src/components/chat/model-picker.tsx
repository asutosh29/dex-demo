import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SUPPORTED_MODELS, type AiProvider } from "@repo/server/models";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/ui/components/ui/popover";
import { PromptInputButton } from "@repo/ui/components/ai-elements/prompt-input";
import {
  ModelSelectorLogo,
  ModelSelectorName,
} from "@repo/ui/components/ai-elements/model-selector";
import { Button } from "@repo/ui/components/ui/button";
import { Check, ChevronDown, KeyRound } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import type { RouterOutputs } from "~/lib/trpc";
import { PROVIDER_LABELS } from "~/lib/ai-providers";
import { groupModelsByProvider, initialProvider } from "~/lib/model-picker";

interface ModelPickerProps {
  aiKeys: RouterOutputs["aiKeys"]["list"] | undefined;
  selectedModel: string;
  onSelect: (modelId: string) => void;
}

/**
 * Two-pane model picker: providers in a left rail (keyless ones marked),
 * the active provider's models on the right with name and model ID.
 */
export function ModelPicker({
  aiKeys,
  selectedModel,
  onSelect,
}: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(
    () =>
      groupModelsByProvider(
        SUPPORTED_MODELS,
        new Set(aiKeys?.map((k) => k.provider)),
      ),
    [aiKeys],
  );
  const [activeProvider, setActiveProvider] = useState<AiProvider>();

  const current = SUPPORTED_MODELS.find((m) => m.id === selectedModel);
  const activeGroup =
    groups.find((g) => g.provider === activeProvider) ?? groups[0];

  const handleOpenChange = (next: boolean) => {
    if (next) setActiveProvider(initialProvider(groups, selectedModel));
    setOpen(next);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <PromptInputButton
          size="sm"
          className="max-w-56 text-muted-foreground"
          aria-label="Choose model"
        >
          {current && <ModelSelectorLogo provider={current.provider} />}
          <ModelSelectorName>
            {current?.name ?? "Choose model"}
          </ModelSelectorName>
          <ChevronDown className="size-3.5 opacity-60" />
        </PromptInputButton>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        collisionPadding={8}
        className="flex w-[min(40rem,calc(100vw-1rem))] flex-col overflow-hidden p-0 sm:h-96 sm:flex-row"
      >
        {/* Provider rail: a scrolling strip on narrow screens, a column from sm up.
            #28 adds the free model entry (with prompts left) above the providers. */}
        <nav
          aria-label="Providers"
          className="flex shrink-0 gap-1 overflow-x-auto border-b p-1.5 sm:w-48 sm:flex-col sm:overflow-x-visible sm:overflow-y-auto sm:border-r sm:border-b-0"
        >
          {groups.map((g) => {
            const isActive = g.provider === activeGroup?.provider;
            return (
              <button
                key={g.provider}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveProvider(g.provider)}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent",
                  isActive && "bg-accent font-medium",
                  !g.hasKey && "text-muted-foreground",
                )}
              >
                <ModelSelectorLogo
                  provider={g.provider}
                  className={cn("size-4", !g.hasKey && "opacity-50")}
                />
                <span className="whitespace-nowrap sm:flex-1 sm:truncate">
                  {PROVIDER_LABELS[g.provider]}
                </span>
                {!g.hasKey && (
                  <KeyRound
                    className="size-3.5 shrink-0 opacity-70"
                    aria-label="No API key"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {activeGroup && !activeGroup.hasKey && (
            <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <span>
                No {PROVIDER_LABELS[activeGroup.provider]} key. Add one to use
                these models.
              </span>
              <Button asChild size="sm" variant="outline" className="h-7">
                <Link to="/dashboard/api-keys" onClick={() => setOpen(false)}>
                  Add key
                </Link>
              </Button>
            </div>
          )}
          <ul
            aria-label={
              activeGroup
                ? `${PROVIDER_LABELS[activeGroup.provider]} models`
                : "Models"
            }
            className="max-h-72 flex-1 overflow-y-auto p-1.5 sm:max-h-none"
          >
            {activeGroup?.models.map((m) => {
              const isSelected = m.id === selectedModel;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={!activeGroup.hasKey}
                    aria-current={isSelected || undefined}
                    onClick={() => {
                      onSelect(m.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-accent disabled:pointer-events-none disabled:opacity-50",
                      isSelected && "bg-accent/60",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {m.name}
                      </div>
                      <div className="truncate font-mono text-xs text-muted-foreground">
                        {m.modelId}
                      </div>
                    </div>
                    {isSelected && <Check className="size-4 shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}
