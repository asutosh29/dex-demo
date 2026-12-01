import { createContext, useContext } from "react";
import { useChat, type Chat, type UIMessage } from "@ai-sdk/react";
import type { ProviderWait } from "~/lib/run-lifecycle";

/** What a thread's last run left behind, beyond useChat's own state. */
export type ChatRunInfo = {
  /** The assistant message whose run stopped at the agent's step limit. */
  stepLimitMessageId: string | null;
  /** The last message of a run the user stopped. */
  stoppedMessageId: string | null;
  /** The latest provider wait the running chat announced, if any. */
  providerWait: ProviderWait | null;
};

export const emptyRunInfo: ChatRunInfo = {
  stepLimitMessageId: null,
  stoppedMessageId: null,
  providerWait: null,
};

/** App-wide chat state: the chosen model, and one chat per thread. */
export type ChatRegistryType = {
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  /** The chat for a thread id, created on first use and kept while the app runs. */
  getChat: (id: string) => Chat<UIMessage>;
  runInfo: Record<string, ChatRunInfo>;
};

export const ChatContext = createContext<ChatRegistryType | undefined>(
  undefined,
);

const useChatRegistry = () => {
  const context = useContext(ChatContext);
  if (!context)
    throw new Error("Chat hooks must be used within a ChatProvider");
  return context;
};

/** One thread's chat: its run state is its own, other threads don't see it. */
export type ChatContextType = ReturnType<typeof useChat> &
  ChatRunInfo & {
    selectedModel: string;
    setSelectedModel: (model: string) => void;
  };

export const useThreadChat = (chatId: string): ChatContextType => {
  const { getChat, runInfo, selectedModel, setSelectedModel } =
    useChatRegistry();
  const chat = useChat({ chat: getChat(chatId), experimental_throttle: 400 });
  return {
    ...chat,
    ...(runInfo[chatId] ?? emptyRunInfo),
    selectedModel,
    setSelectedModel,
  };
};

/** The open thread's chat, provided by the thread page. */
export const ThreadChatContext = createContext<ChatContextType | undefined>(
  undefined,
);

export const useChatContext = () => {
  const context = useContext(ThreadChatContext);
  if (!context)
    throw new Error("useChatContext must be used within a thread's chat");
  return context;
};
