import { Chat, type UIMessage } from "@ai-sdk/react";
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
import {
  FREE_PROVIDER,
  SUPPORTED_MODELS,
  type ChatProviderId,
} from "@repo/server/models";
import {
  ChatContext,
  emptyRunInfo,
  type ChatRegistryType,
  type ChatRunInfo,
} from "./chat-context";
import { handleGlobalError } from "~/lib/global-error-handler";
import { trpc } from "~/lib/trpc";
import type { RunStatus } from "@repo/server/run-status";
export const ChatProvider = ({ children }: { children: ReactNode }) => {
  const [selectedModel, setSelectedModel] = useState<string>(
    () => localStorage.getItem("dex-selected-model") || SUPPORTED_MODELS[0].id,
  );
  const [modelProvider, setModelProvider] = useState<ChatProviderId>(
    () =>
      (localStorage.getItem("dex-model-provider") as ChatProviderId) ||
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
  const [runInfo, setRunInfo] = useState<Record<string, ChatRunInfo>>({});
  // One chat per thread, so a run's state stays with the thread it ran in.
  // A run left behind keeps streaming here (the server saves its reply).
  const [chats] = useState(() => new Map<string, Chat<UIMessage>>());
  const titleRefreshTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(
    new Set(),
  );

  useEffect(() => {
    const timers = titleRefreshTimersRef.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const getChat = useCallback(
    (id: string) => {
      const existing = chats.get(id);
      if (existing) return existing;
      const update = (patch: Partial<ChatRunInfo>) =>
        setRunInfo((all) => ({
          ...all,
          [id]: { ...(all[id] ?? emptyRunInfo), ...patch },
        }));
      const chat = new Chat<UIMessage>({
        id,
        transport,
        // The server announces provider waits as transient data parts.
        onData: (part) => {
          if (part.type !== "data-run-status") return;
          update({
            providerWait: {
              status: part.data as RunStatus,
              receivedAt: Date.now(),
            },
          });
        },
        onFinish: ({ message, messages, finishReason, isAbort, isError }) => {
          update({
            providerWait: null,
            // A run the user stopped is marked on the last message it left
            // (the partial reply, or the user's message when nothing came
            // back yet).
            stoppedMessageId: isAbort ? (messages.at(-1)?.id ?? null) : null,
            // A run that ends still wanting to call tools hit the step limit.
            stepLimitMessageId:
              finishReason === "tool-calls" && !isAbort && !isError
                ? message.id
                : null,
          });
          // A free prompt was taken (or given back): refresh what's left.
          void utils.freeAllowance.status.invalidate();
          // Ensure a newly created thread appears in the sidebar immediately.
          void utils.threads.list.invalidate();
          // Mastra generates the thread title asynchronously after the first turn;
          // schedule one short follow-up invalidation to pick up the generated title.
          if (messages.length <= 2 && !isError) {
            const timer = setTimeout(() => {
              titleRefreshTimersRef.current.delete(timer);
              void utils.threads.list.invalidate();
            }, 3000);
            titleRefreshTimersRef.current.add(timer);
          }
          // If the assistant invoked tools (e.g. saving links or creating collections),
          // refresh collection and recent-item caches.
          const usedTools = message.parts?.some((p) =>
            p.type.startsWith("tool-"),
          );
          if (usedTools) {
            void utils.collections.get.invalidate();
            void utils.collections.getUserCollections.invalidate();
            void utils.collections.getCollectionsAndItemsCount.invalidate();
            void utils.items.getRecents.invalidate();
          }
        },
        onError: (error) => {
          update({ providerWait: null });
          console.log("error", error);
          handleGlobalError(error);
          void utils.freeAllowance.status.invalidate();
        },
      });
      chats.set(id, chat);
      return chat;
    },
    [chats, transport, utils],
  );

  // Keep the provider in step with the chosen model. Stable identity:
  // consumers list it in effect dependencies, and a new function each render
  // re-runs those effects (the thread page and prompt input can then keep
  // overriding each other's model choice).
  const handleModelChange = useCallback((model: string) => {
    setSelectedModel(model);
    // The free model's ID is `free/<model>`, outside the catalogue.
    if (model.startsWith(`${FREE_PROVIDER}/`)) {
      setModelProvider(FREE_PROVIDER);
      return;
    }
    const entry = SUPPORTED_MODELS.find((m) => m.id === model);
    if (entry) setModelProvider(entry.provider);
  }, []);

  const value: ChatRegistryType = {
    selectedModel,
    setSelectedModel: handleModelChange,
    getChat,
    runInfo,
  };

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};
