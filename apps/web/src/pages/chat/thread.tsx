import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@repo/ui/components/ai-elements/conversation";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { authClient } from "~/lib/auth-client";
import { trpc } from "~/lib/trpc";
import { ChatPromptInput } from "~/components/chat/chat-prompt-input";
import { toAISdkV5Messages } from "@mastra/ai-sdk/ui";
import { MessageParts } from "~/components/chat/message-parts";
import { ThreadNotFound } from "~/components/chat/thread-not-found";
import { LoadOlderMessages } from "~/components/chat/load-older-messages";
import { chatScroll } from "~/lib/chat/scroll-memory";
import {
  Message,
  MessageContent,
} from "@repo/ui/components/ai-elements/message";
import {
  ThreadChatContext,
  useThreadChat,
} from "~/components/providers/chat-context";
import { chatErrorCallout } from "~/lib/errors";
import { ChatErrorCallout } from "~/components/chat/tool-ui/chat-error-callout";
import { runLifecycleView } from "~/lib/run-lifecycle";
import { Button } from "@repo/ui/components/ui/button";
import { Shimmer } from "@repo/ui/components/ai-elements/shimmer";
import { SOFT_SURFACE } from "~/lib/ui-tokens";

/** How many messages a long thread shows at first, and adds per scroll-up. */
const MESSAGE_PAGE_SIZE = 20;

export default function Thread() {
  const { threadId } = useParams<{ threadId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: session } = authClient.useSession();
  const userName = session?.user?.name?.split(" ")[0] ?? "there";

  // The onboarding tour opens the seeded chat with ?tour=chat. Loaded on
  // demand, so the tour isn't in the chat page's bundle.
  const tour = new URLSearchParams(location.search).get("tour");
  useEffect(() => {
    if (tour !== "chat") return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("~/components/dashboard/onboarding/chat-tour").then((m) => {
      if (cancelled) return;
      stop = m.startChatTour({
        onNewChat: () => navigate("/chat"),
      });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [tour, threadId, navigate]);

  // A new chat gets its id up front, so its first send keeps the same chat
  // (and stream) when the page moves to /chat/:id. Each visit to /chat
  // starts a fresh one.
  const [newChatId, setNewChatId] = useState(() => crypto.randomUUID());
  const [prevThreadId, setPrevThreadId] = useState(threadId);
  // Older messages of a long thread stay hidden until the reader scrolls up.
  const [hiddenCount, setHiddenCount] = useState(0);
  // The thread whose messages the window was last sized for.
  const [windowedThreadId, setWindowedThreadId] = useState<string>();
  if (threadId !== prevThreadId) {
    setPrevThreadId(threadId);
    setWindowedThreadId(undefined);
    if (!threadId) setNewChatId(crypto.randomUUID());
  }
  const chatId = threadId ?? newChatId;

  // Run state belongs to this thread's chat; other threads keep their own.
  const chat = useThreadChat(chatId);

  // A thread we just started exists only once its first message is sent,
  // so its history isn't fetched while this page holds its messages (it
  // would be THREAD_NOT_FOUND until then). The navigation state survives a
  // reload, so an empty chat after a reload still loads its history.
  const startedHere =
    (location.state as { startedHere?: boolean } | null)?.startedHere === true;
  const holdsStartedChat = startedHere && chat.messages.length > 0;
  const { data: historyData, error: historyError } =
    trpc.threads.getHistory.useQuery(
      { threadId: threadId! },
      {
        enabled: !!threadId && !holdsStartedChat,
        retry: (failureCount, error) =>
          error.data?.code !== "THREAD_NOT_FOUND" && failureCount < 3,
        meta: { skipGlobalError: true },
      },
    );
  const threadNotFound = historyError?.data?.code === "THREAD_NOT_FOUND";

  const {
    messages,
    sendMessage,
    regenerate,
    setMessages,
    status,
    error,
    selectedModel,
    setSelectedModel,
    stepLimitMessageId,
    stoppedMessageId,
    providerWait,
  } = chat;
  const now = useNow(providerWait !== null);

  const activeThreadIdKey = threadId || "new";

  // When we switch to a new thread, load its saved model (or fallback)
  useEffect(() => {
    try {
      const threadModels = JSON.parse(
        localStorage.getItem("dex-thread-models") || "{}",
      );
      if (
        threadModels[activeThreadIdKey] &&
        threadModels[activeThreadIdKey] !== selectedModel
      ) {
        setSelectedModel(threadModels[activeThreadIdKey]);
      }
    } catch {
      // Ignore unreadable saved models; keep the current selection.
    }
    // We intentionally exclude selectedModel from dependencies to avoid overriding manual user changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadIdKey, setSelectedModel]);

  // When selectedModel changes, save it for the current thread
  useEffect(() => {
    if (!selectedModel) return;
    try {
      const threadModels = JSON.parse(
        localStorage.getItem("dex-thread-models") || "{}",
      );
      if (threadModels[activeThreadIdKey] !== selectedModel) {
        threadModels[activeThreadIdKey] = selectedModel;
        localStorage.setItem("dex-thread-models", JSON.stringify(threadModels));
      }
    } catch {
      // Ignore storage errors; remembering the model is best effort.
    }
  }, [selectedModel, activeThreadIdKey]);

  // const showSuggestions = !isAiKeysLoading && (aiKeys?.length ?? 0) > 0;
  const showSuggestions = false;

  // Show the saved history, unless this chat already holds the thread live
  // (it ran here, or history was already loaded).
  const hasMessages = messages.length > 0;
  useEffect(() => {
    if (!historyData || !threadId || hasMessages) return;
    setMessages(toAISdkV5Messages(historyData.messages));
  }, [historyData, threadId, hasMessages, setMessages]);

  // Size the window once per thread, the first time it has messages: from
  // history, or already in memory from an earlier visit. Messages that
  // arrive after that (new turns) are always shown.
  if (threadId && hasMessages && windowedThreadId !== threadId) {
    setWindowedThreadId(threadId);
    // Back to a thread left mid-history: show the same messages as then.
    const saved = chatScroll.get(threadId);
    setHiddenCount(
      saved
        ? Math.min(saved.hiddenCount, messages.length)
        : Math.max(0, messages.length - MESSAGE_PAGE_SIZE),
    );
  }
  // Whether this thread reopens where it was left, read once per thread so
  // StickToBottom keeps one setting for its life.
  const restoresScroll = useMemo(() => !!chatScroll.get(chatId), [chatId]);

  const showOlderMessages = useCallback(
    () => setHiddenCount((n) => Math.max(0, n - MESSAGE_PAGE_SIZE)),
    [],
  );
  const visibleMessages =
    hiddenCount > 0 ? messages.slice(hiddenCount) : messages;

  // Don't show a thread until its history is in, so it opens already at the
  // bottom instead of rendering empty and then scrolling down to the end.
  const historyLoaded =
    !threadId ||
    hasMessages ||
    threadNotFound ||
    (historyData !== undefined && historyData.messages.length === 0);

  const isStreaming = status === "streaming";
  const { showThinking, showError, waitNotice } = runLifecycleView({
    status,
    hasError: !!error,
    wait: providerWait,
    now,
  });
  const showGreeting = !threadId && messages.length === 0;

  const handleSend = (text: string) => {
    if (!threadId) {
      sendMessage(
        { text },
        { body: { threadId: chatId, userId: session?.user?.id } },
      );
      navigate(`/chat/${chatId}`, {
        replace: true,
        state: { startedHere: true },
      });
    } else {
      sendMessage({ text }, { body: { threadId, userId: session?.user?.id } });
    }
  };

  // Rerun the last user message of the failed run.
  const handleRetry = () => {
    void regenerate({ body: { threadId, userId: session?.user?.id } });
  };

  if (threadNotFound) {
    return (
      <div className="flex flex-col h-[calc(100dvh-3.5rem-env(safe-area-inset-top,0px))]">
        <ThreadNotFound />
      </div>
    );
  }

  return (
    <ThreadChatContext.Provider value={chat}>
      <div className="flex flex-col h-[calc(100dvh-3.5rem-env(safe-area-inset-top,0px))]">
        {showGreeting ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 sm:gap-8 px-4 pb-8 sm:pb-20">
            <div className="flex flex-col items-center gap-2 text-center">
              <h1 className="text-2xl sm:text-4xl font-medium text-muted-foreground">
                Hi {userName}!
              </h1>
              <h2 className="text-3xl sm:text-5xl font-semibold tracking-tight">
                What should we explore?
              </h2>
            </div>

            {showSuggestions && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl w-full mt-4">
                {/* TODO: Make this dynamic by referring to recent activity and making an LLM call */}
                {[
                  "Summarize my recent collections",
                  "What APIs did I save recently?",
                  "Help me categorize my ungrouped items",
                  "Show me resources about React",
                ].map((suggestion, index) => (
                  <button
                    key={index}
                    onClick={() => handleSend(suggestion)}
                    className={`text-left p-4 cursor-pointer text-sm text-muted-foreground hover:text-foreground ${SOFT_SURFACE}`}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : !historyLoaded ? (
          <div className="flex-1" aria-busy="true" />
        ) : (
          // Keyed by thread: chats stay in memory between visits, so without
          // a fresh scroller a thread would open at the last one's offset.
          <Conversation
            key={chatId}
            className="overscroll-contain"
            // A restored position must not be scrolled to the end.
            initial={restoresScroll ? false : "instant"}
          >
            <ConversationContent className="max-w-3xl mx-auto w-full px-3 sm:px-4">
              <LoadOlderMessages
                chatId={chatId}
                hiddenCount={hiddenCount}
                onLoadMore={showOlderMessages}
              />
              {/* <DebugPanel messages={messages} /> */}
              {visibleMessages.map((message, index) => (
                <Fragment key={message.id}>
                  <Message from={message.role}>
                    <MessageContent>
                      <MessageParts
                        key={message.id}
                        message={message}
                        isLastMessage={index === visibleMessages.length - 1}
                        isStreaming={isStreaming}
                        isStopped={message.id === stoppedMessageId}
                      />
                      {message.id === stepLimitMessageId && (
                        <p className="text-sm text-muted-foreground">
                          I stopped here because this request needed too many
                          steps. Try a narrower question.
                        </p>
                      )}
                      {message.role === "assistant" &&
                        message.id === stoppedMessageId && <StoppedNote />}
                    </MessageContent>
                  </Message>
                  {/* Stopped before any reply came back. */}
                  {message.role === "user" &&
                    message.id === stoppedMessageId && <StoppedNote />}
                </Fragment>
              ))}
              {showThinking && (
                <div role="status" className="text-sm">
                  <Shimmer>Thinking…</Shimmer>
                </div>
              )}
              {waitNotice && (
                <div role="status" className="text-sm text-muted-foreground">
                  {waitNotice}
                </div>
              )}
              {/* The last run failed; useChat clears this on the next send or retry. */}
              {showError && error && (
                <RunErrorCallout error={error} onRetry={handleRetry} />
              )}
            </ConversationContent>
            <ConversationScrollButton />
          </Conversation>
        )}

        {/* Add a linear gradient bg-background at bottom and fade it out to the top */}
        <div className="sticky bottom-0 bg-linear-to-t from-background from-50% to-transparent px-3 sm:px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pt-4 sm:pb-4">
          {/* Same width as the messages, so the box doesn't grow on the first send. */}
          <ChatPromptInput
            className="max-w-3xl mx-auto w-full rounded-2xl bg-popover/95 ring-1 ring-black/6 dark:ring-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.06)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.35)] [&_[data-slot=input-group]]:border-0 [&_[data-slot=input-group]]:shadow-none [&_[data-slot=input-group]]:rounded-2xl"
            sendMessage={handleSend}
          />
        </div>
      </div>
    </ThreadChatContext.Provider>
  );
}

function StoppedNote() {
  return <p className="text-sm text-muted-foreground">Stopped.</p>;
}

/** The current time, re-read every quarter second while `ticking`. */
function useNow(ticking: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}

/** The callout ending a failed run, with Try again and, for key problems, a link to the model keys page. */
function RunErrorCallout({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const { title, description, settingsLink } = chatErrorCallout(error);
  return (
    <ChatErrorCallout
      title={title}
      description={description}
      onRetry={onRetry}
      action={
        settingsLink ? (
          <Button asChild size="sm" variant="ghost">
            <Link to="/settings/model-keys">Model keys</Link>
          </Button>
        ) : undefined
      }
    />
  );
}
