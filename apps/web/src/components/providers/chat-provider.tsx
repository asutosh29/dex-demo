import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { backendUrl } from "~/lib/backend-url";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { SUPPORTED_MODELS, type AiProvider } from "@repo/server/models";
import { ChatContext, type ChatContextType } from "./chat-context";
import { handleGlobalError } from "~/lib/global-error-handler";
import { trpc } from "~/lib/trpc";
import type { ProviderWait } from "~/lib/run-lifecycle";
import type { RunStatus } from "@repo/server/run-status";
export const ChatProvider = ({ children }: { children: ReactNode }) => {
  const [selectedModel, setSelectedModel] = useState<string>(
    () => localStorage.getItem("dex-selected-model") || SUPPORTED_MODELS[0].id,
  );
  const [modelProvider, setModelProvider] = useState<AiProvider>(
    () =>
      (localStorage.getItem("dex-model-provider") as AiProvider) ||
      SUPPORTED_MODELS[0].provider,
  );

  const latestStateRef = useRef({ selectedModel, modelProvider });

  useEffect(() => {
    localStorage.setItem("dex-selected-model", selectedModel);
    localStorage.setItem("dex-model-provider", modelProvider);
    latestStateRef.current = { selectedModel, modelProvider };
  }, [selectedModel, modelProvider]);

  const transport = useMemo(
    () =>
      // The ref is read inside prepareSendMessagesRequest, which runs when a
      // message is sent, not during render.
      // eslint-disable-next-line react-hooks/refs
      new DefaultChatTransport({
        api: backendUrl("chat"),
        fetch: async (url, init) => {
          return fetch(url, {
            ...init,
            credentials: "include", // This is the magic line
          });
        },
        prepareSendMessagesRequest({ messages, body }) {
          console.log("messages", messages);
          console.log("body", body);
          const { selectedModel, modelProvider } = latestStateRef.current;
          console.log("modelProvider", modelProvider);
          console.log("selectedModel", selectedModel);
          // The server accepts exactly these fields; the acting user comes
          // from the session cookie.
          return {
            body: {
              messages: [messages[messages.length - 1]],
              threadId: body?.threadId,
              provider: modelProvider,
              model: selectedModel,
            },
          };
        },
      }),
    [],
  );
  const utils = trpc.useUtils();
  const [stepLimitMessageId, setStepLimitMessageId] = useState<string | null>(
    null,
  );
  const [stoppedMessageId, setStoppedMessageId] = useState<string | null>(null);
  const [providerWait, setProviderWait] = useState<ProviderWait | null>(null);
  const chat = useChat({
    transport,
    experimental_throttle: 400,
    // The server announces provider waits as transient data parts.
    onData: (part) => {
      if (part.type !== "data-run-status") return;
      setProviderWait({
        status: part.data as RunStatus,
        receivedAt: Date.now(),
      });
    },
    onFinish: ({ message, messages, finishReason, isAbort, isError }) => {
      setProviderWait(null);
      // A run the user stopped is marked on the last message it left (the
      // partial reply, or the user's message when nothing came back yet).
      setStoppedMessageId(isAbort ? (messages.at(-1)?.id ?? null) : null);
      // A run that ends still wanting to call tools hit the step limit.
      setStepLimitMessageId(
        finishReason === "tool-calls" && !isAbort && !isError
          ? message.id
          : null,
      );
      // A free prompt was taken (or given back): refresh what's left.
      void utils.freeAllowance.status.invalidate();
    },
    onError: (error) => {
      setProviderWait(null);
      console.log("error", error);
      handleGlobalError(error);
      void utils.freeAllowance.status.invalidate();
    },
  });

  // Keep the provider in step with the chosen model. Stable identity:
  // consumers list it in effect dependencies, and a new function each render
  // re-runs those effects (the thread page and prompt input can then keep
  // overriding each other's model choice).
  const handleModelChange = useCallback((model: string) => {
    setSelectedModel(model);
    const entry = SUPPORTED_MODELS.find((m) => m.id === model);
    if (entry) setModelProvider(entry.provider);
  }, []);

  const value: ChatContextType = {
    ...chat,
    selectedModel,
    setSelectedModel: handleModelChange,
    stepLimitMessageId,
    stoppedMessageId,
    providerWait,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};
