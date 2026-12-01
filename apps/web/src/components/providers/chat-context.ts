import { createContext, useContext } from "react";
import type { useChat } from "@ai-sdk/react";
import type { ProviderWait } from "~/lib/run-lifecycle";

export type ChatContextType = ReturnType<typeof useChat> & {
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  /** The assistant message whose run stopped at the agent's step limit. */
  stepLimitMessageId: string | null;
  /** The last message of a run the user stopped. */
  stoppedMessageId: string | null;
  /** The latest provider wait the running chat announced, if any. */
  providerWait: ProviderWait | null;
};

export const ChatContext = createContext<ChatContextType | undefined>(
  undefined,
);

export const useChatContext = () => {
  const context = useContext(ChatContext);
  if (!context)
    throw new Error("useChatContext must be used within a ChatProvider");
  return context;
};
