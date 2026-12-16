import { useState, type ChangeEvent, useEffect, useMemo, useRef } from "react";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@repo/ui/components/ai-elements/prompt-input";
import { SUPPORTED_MODELS } from "@repo/server/models";
import { trpc, type RouterOutputs } from "~/lib/trpc";
import { useChatContext } from "../providers/chat-context";
import { ModelPicker } from "./model-picker";
import { Button } from "@repo/ui/components/ui/button";
import { Link, useParams } from "react-router-dom";
import { toast } from "@repo/ui/components/ui/sonner";
import { CircleDashed, Square } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import { cn } from "@repo/ui/lib/utils";
import { DIALOG_SURFACE } from "~/lib/ui-tokens";
import { useKeyDialogStore } from "~/lib/stores/key-dialog-store";
import { runLifecycleView } from "~/lib/run-lifecycle";
import { createSendGuard } from "~/lib/send-guard";

interface ChatPromptInputProps {
  className?: string;
  sendMessage: (text: string) => void;
}

export function ChatPromptInput({
  className,
  sendMessage,
}: ChatPromptInputProps) {
  const [text, setText] = useState("");
  const { selectedModel, setSelectedModel, status, error, stop, messages } =
    useChatContext();
  const { threadId } = useParams<{ threadId: string }>();
  // Threads already warned about a prompt-cache reset (once per thread)
  const cacheNoticeShown = useRef(new Set<string>());
  const [showApiKeyAlert, setShowApiKeyAlert] = useState(false);

  const { data: aiKeys } = trpc.aiKeys.list.useQuery();
  // Keyless users get a few free prompts on the server-funded free model.
  const { data: freeAllowance } = trpc.freeAllowance.status.useQuery();
  const freeOffered = freeAllowance?.offered === true;
  // Null prompts left means unlimited free prompts.
  const freePromptsLeft = freeOffered
    ? (freeAllowance.promptsLeft ?? Infinity)
    : 0;
  const freeExhausted = freeOffered && freePromptsLeft === 0;
  const usingFree = freeOffered && selectedModel === freeAllowance.model;
  const availableProviders = useMemo(
    () =>
      new Set(
        aiKeys?.map(
          (k: RouterOutputs["aiKeys"]["list"][number]) => k.provider,
        ) || [],
      ),
    [aiKeys],
  );

  // Sync initial model selection if the current selected model isn't available
  useEffect(() => {
    // The free model stays selected while it's offered (to admins with keys).
    if (usingFree) return;
    if (aiKeys && aiKeys.length > 0) {
      const currentModel = SUPPORTED_MODELS.find((m) => m.id === selectedModel);
      const isCurrentAvailable =
        currentModel && availableProviders.has(currentModel.provider);

      if (!isCurrentAvailable) {
        const firstAvailable = SUPPORTED_MODELS.find((m) =>
          availableProviders.has(m.provider),
        );
        if (firstAvailable) {
          setSelectedModel(firstAvailable.id);
        }
      }
    }
  }, [aiKeys, availableProviders, selectedModel, setSelectedModel, usingFree]);

  const hasKeyedModel = SUPPORTED_MODELS.some((m) =>
    availableProviders.has(m.provider),
  );

  // Without any key, start on the free model while prompts are left.
  useEffect(() => {
    if (
      !hasKeyedModel &&
      freeAllowance?.offered &&
      freePromptsLeft > 0 &&
      selectedModel !== freeAllowance.model
    ) {
      setSelectedModel(freeAllowance.model);
    }
  }, [
    freeAllowance,
    freePromptsLeft,
    hasKeyedModel,
    selectedModel,
    setSelectedModel,
  ]);

  const isNoModelAvailable = !hasKeyedModel && freePromptsLeft === 0;
  // A failed run shows the normal send button, not the SDK's error icon.
  const { submitStatus, inProgress: isGenerating } = runLifecycleView({
    status,
    hasError: !!error,
  });

  // One message per run: Enter does nothing while a run is in progress (the
  // typed text stays), including a quick second Enter before status flips.
  const [sendGuard] = useState(createSendGuard);
  useEffect(() => {
    sendGuard.statusChanged();
  }, [status, sendGuard]);

  const handleModelChange = (model: string) => {
    const key = threadId ?? "new";
    const hasReplies = messages.some((m) => m.role === "assistant");
    if (
      model !== selectedModel &&
      hasReplies &&
      !cacheNoticeShown.current.has(key)
    ) {
      cacheNoticeShown.current.add(key);
      toast.info(
        "Switching models resets the provider's prompt cache. The next replies may be slower and cost more.",
      );
    }
    setSelectedModel(model);
  };

  const handleTextareaInteraction = (e: React.SyntheticEvent) => {
    if (isNoModelAvailable) {
      e.preventDefault();
      if ("blur" in e.target && typeof e.target.blur === "function") {
        e.target.blur();
      }
      if (freeExhausted) useKeyDialogStore.getState().openAny();
      else setShowApiKeyAlert(true);
    }
  };

  return (
    <>
      {freeExhausted ? (
        <div
          role="status"
          className="max-w-3xl mx-auto w-full mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-200/55 dark:bg-muted/60 px-4 py-2.5 text-sm"
        >
          <span>
            You've used your {freeAllowance.promptLimit} free messages. Add an
            API key from any supported provider to keep chatting.
          </span>
          <Button
            size="sm"
            className="rounded-full"
            onClick={() => useKeyDialogStore.getState().openAny()}
          >
            Add API key
          </Button>
        </div>
      ) : (
        usingFree &&
        freePromptsLeft === 1 && (
          <div
            role="status"
            className="max-w-3xl mx-auto w-full mb-2 rounded-2xl bg-zinc-200/55 dark:bg-muted/60 px-4 py-2.5 text-sm text-muted-foreground"
          >
            This is your last free message. Add your own API key to keep
            chatting.
          </div>
        )
      )}
      <PromptInput
        onSubmit={() => {
          if (!sendGuard.trySend({ inProgress: isGenerating })) return;
          sendMessage(text);
          setText("");
        }}
        className={className}
        data-tour="chat-input"
      >
        <PromptInputBody>
          <PromptInputTextarea
            value={text}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
              if (isNoModelAvailable) return;
              setText(e.target.value);
            }}
            onKeyDown={(e) => {
              // Stops the form submitting (and clearing the input) at all.
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                sendGuard.blocks({ inProgress: isGenerating })
              ) {
                e.preventDefault();
              }
            }}
            onClick={handleTextareaInteraction}
            onFocus={handleTextareaInteraction}
            placeholder="Ask dex"
            enterKeyHint="send"
            className="text-base sm:text-sm"
            readOnly={isNoModelAvailable}
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools>
            <ModelPicker
              aiKeys={aiKeys}
              freeAllowance={freeAllowance}
              selectedModel={selectedModel}
              onSelect={handleModelChange}
            />
          </PromptInputTools>

          <PromptInputSubmit
            status={submitStatus}
            onStop={() => {
              stop();
            }}
            disabled={(!text.trim() && !isGenerating) || isNoModelAvailable}
            className="rounded-full"
          >
            {isGenerating ? (
              <div className="relative flex items-center justify-center text-destructive">
                <CircleDashed className="size-4 animate-spin" />
                <Square className="absolute size-1.5 fill-current" />
              </div>
            ) : undefined}
          </PromptInputSubmit>
        </PromptInputFooter>
      </PromptInput>

      <Dialog open={showApiKeyAlert} onOpenChange={setShowApiKeyAlert}>
        <DialogContent
          className={cn("w-[calc(100%-2rem)] sm:max-w-[425px]", DIALOG_SURFACE)}
        >
          <DialogHeader>
            <DialogTitle>API Key Required</DialogTitle>
            <DialogDescription>
              You need to add an API key first before you can proceed with
              chatting.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => setShowApiKeyAlert(false)}
            >
              Cancel
            </Button>
            <Button asChild className="rounded-full">
              <Link to="/settings/model-keys">Add API Keys</Link>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
