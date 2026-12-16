import { authClient } from "~/lib/auth-client";
import { ChatPromptInput } from "~/components/chat/chat-prompt-input";

export default function NewChat() {
  const { data: session } = authClient.useSession();
  const userName = session?.user?.name?.split(" ")[0] ?? "there";

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 sm:gap-8 px-4 pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl sm:text-4xl font-medium text-muted-foreground">
          Hi {userName}!
        </h1>
        <h2 className="text-3xl sm:text-5xl font-semibold tracking-tight">
          What should we explore?
        </h2>
      </div>

      <ChatPromptInput className="w-full max-w-3xl" />
    </div>
  );
}
