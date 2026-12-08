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
import { Check, ChevronDown, Gift, KeyRound } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { CONTROL_SURFACE, POPOVER_SURFACE } from "~/lib/ui-tokens";
import type { RouterOutputs } from "~/lib/trpc";
import { PROVIDER_LABELS } from "~/lib/ai-providers";
import { groupModelsByProvider, initialProvider } from "~/lib/model-picker";

type FreeAllowance = RouterOutputs["freeAllowance"]["status"];

interface ModelPickerProps {
  aiKeys: RouterOutputs["aiKeys"]["list"] | undefined;
  /** Shown as a "Free" entry above the providers when it's offered. */
  freeAllowance: FreeAllowance | undefined;
  selectedModel: string;
  onSelect: (modelId: string) => void;
}

/** The rail entry for the free model, alongside the providers. */
const FREE_ENTRY = "free";
type RailEntry = AiProvider | typeof FREE_ENTRY;

/**
 * Two-pane model picker: providers in a left rail (keyless ones marked),
 * the active provider's models on the right with name and model ID.
 */
export function ModelPicker({
  aiKeys,
  freeAllowance,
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
  const [activeEntry, setActiveEntry] = useState<RailEntry>();

  const free = freeAllowance?.offered ? freeAllowance : undefined;
  const freeActive = !!free && activeEntry === FREE_ENTRY;
  const current = SUPPORTED_MODELS.find((m) => m.id === selectedModel);
  const isFreeSelected = !!free && selectedModel === free.model;
  const activeGroup = freeActive
    ? undefined
    : (groups.find((g) => g.provider === activeEntry) ?? groups[0]);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setActiveEntry(
        isFreeSelected || (free && !aiKeys?.length)
          ? FREE_ENTRY
          : initialProvider(groups, selectedModel),
      );
    }
    setOpen(next);
  };

  const choose = (modelId: string) => {
    onSelect(modelId);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <PromptInputButton
          size="sm"
          className={cn(
            "max-w-56 h-7 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground",
            CONTROL_SURFACE,
          )}
          aria-label="Choose model"
        >
          {isFreeSelected ? (
            <Gift className="size-3.5 shrink-0" />
          ) : (
            current && <ModelSelectorLogo provider={current.provider} />
          )}
          <ModelSelectorName>
            {isFreeSelected
              ? `${free.modelName} (free)`
              : (current?.name ?? "Choose model")}
          </ModelSelectorName>
          <ChevronDown className="size-3.5 opacity-60" />
        </PromptInputButton>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        sideOffset={8}
        collisionPadding={8}
        className={cn(
          "flex w-[min(40rem,calc(100vw-1rem))] flex-col overflow-hidden p-0 sm:h-96 sm:flex-row",
          POPOVER_SURFACE,
        )}
      >
        {/* Provider rail: a scrolling strip on narrow screens, a column from sm up.
            Keyless users get the free model entry (with prompts left) first. */}
        <nav
          aria-label="Providers"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-border/50 p-2 sm:w-48 sm:flex-col sm:overflow-x-visible sm:overflow-y-auto sm:border-r sm:border-b-0"
        >
          {free && (
            <button
              type="button"
              aria-pressed={freeActive}
              onClick={() => setActiveEntry(FREE_ENTRY)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-zinc-200/60 dark:hover:bg-muted/70 cursor-pointer",
                freeActive && "bg-zinc-200/80 dark:bg-muted font-medium",
              )}
            >
              <Gift className="size-4 shrink-0" />
              <span className="whitespace-nowrap sm:flex-1 sm:truncate">
                Free
              </span>
              {free.promptsLeft !== null && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {free.promptsLeft} left
                </span>
              )}
            </button>
          )}
          {groups.map((g) => {
            const isActive = g.provider === activeGroup?.provider;
            return (
              <button
                key={g.provider}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveEntry(g.provider)}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-zinc-200/60 dark:hover:bg-muted/70 cursor-pointer",
                  isActive && "bg-zinc-200/80 dark:bg-muted font-medium",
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
          {freeActive && (
            <FreeModelPane
              free={free}
              selectedModel={selectedModel}
              onChoose={choose}
              onAddKey={() => setOpen(false)}
            />
          )}
          {activeGroup && !activeGroup.hasKey && (
            <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <span>
                No {PROVIDER_LABELS[activeGroup.provider]} key. Add one to use
                these models.
              </span>
              <Button asChild size="sm" variant="outline" className="h-7">
                <Link to="/settings/model-keys" onClick={() => setOpen(false)}>
                  Add key
                </Link>
              </Button>
            </div>
          )}
          {activeGroup && (
            <ul
              aria-label={`${PROVIDER_LABELS[activeGroup.provider]} models`}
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
                      onClick={() => choose(m.id)}
                      className={modelRowClass(isSelected)}
                    >
                      <ModelRowLabel name={m.name} modelId={m.modelId} />
                      {isSelected && <Check className="size-4 shrink-0" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const modelRowClass = (isSelected: boolean) =>
  cn(
    "flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-zinc-200/60 dark:hover:bg-muted/70 cursor-pointer disabled:pointer-events-none disabled:opacity-50",
    isSelected && "bg-zinc-200/80 dark:bg-muted",
  );

function ModelRowLabel({ name, modelId }: { name: string; modelId: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="truncate text-sm font-medium">{name}</div>
      <div className="truncate font-mono text-xs text-muted-foreground">
        {modelId}
      </div>
    </div>
  );
}

/**
 * The free model with the user's prompts left and the way to a key; no
 * banner when their free prompts are unlimited.
 */
function FreeModelPane({
  free,
  selectedModel,
  onChoose,
  onAddKey,
}: {
  free: FreeAllowance;
  selectedModel: string;
  onChoose: (modelId: string) => void;
  onAddKey: () => void;
}) {
  const isSelected = selectedModel === free.model;
  return (
    <>
      {free.promptsLeft !== null && (
        <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          <span>
            {free.promptsLeft} of {free.promptLimit} free messages left. Add a
            key for unlimited chat.
          </span>
          <Button asChild size="sm" variant="outline" className="h-7">
            <Link to="/settings/model-keys" onClick={onAddKey}>
              Add key
            </Link>
          </Button>
        </div>
      )}
      <ul aria-label="Free model" className="flex-1 overflow-y-auto p-1.5">
        <li>
          <button
            type="button"
            disabled={free.promptsLeft === 0}
            aria-current={isSelected || undefined}
            onClick={() => onChoose(free.model)}
            className={modelRowClass(isSelected)}
          >
            <ModelRowLabel name={free.modelName} modelId={free.modelId} />
            {isSelected && <Check className="size-4 shrink-0" />}
          </button>
        </li>
      </ul>
    </>
  );
}
