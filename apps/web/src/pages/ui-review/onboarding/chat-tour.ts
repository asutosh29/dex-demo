import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";

/** Title of the seeded research chat (see .scratchpad/seed-user.sh). */
export const SEED_THREAD_TITLE = "Harness engineering research";

const INPUT = '[data-tour="chat-input"]';

/** Wait for the chat's messages and input to render, up to `ms`. */
async function ready(ms: number) {
  const start = Date.now();
  while (
    !document.querySelector("[data-tool]") ||
    !document.querySelector(INPUT)
  ) {
    if (Date.now() - start > ms) return false;
    await new Promise((r) => setTimeout(r, 150));
  }
  // The chat jumps to its newest message once it has loaded; start after.
  await new Promise((r) => setTimeout(r, 800));
  return true;
}

/**
 * One note on the seeded research chat: the chat shows its own work, so
 * the tour only points at the box and hands over. Returns a stop function.
 */
export function startChatTour({ onNewChat }: { onNewChat: () => void }) {
  let stopped = false;
  let tour: ReturnType<typeof driver> | null = null;

  void ready(8000).then((ok) => {
    if (!ok || stopped) return;
    tour = driver({
      popoverClass: "dex-tour",
      overlayOpacity: 0.6,
      stagePadding: 6,
      stageRadius: 8,
      doneBtnText: "Done",
      // One step: nothing to go back to.
      showButtons: ["next", "close"],
      steps: [
        {
          element: INPUT,
          // The box stays usable: typing a follow-up is the point.
          disableActiveInteraction: false,
          popover: {
            title: "Dex did this research",
            description:
              "Above, it read your collections, searched the web and saved what was worth keeping. Ask a follow-up, like <b>which one should I read first?</b>",
            side: "top",
            align: "center",
          },
        },
      ],
      onPopoverRender: (popover) => {
        const newChat = document.createElement("button");
        newChat.textContent = "New chat";
        newChat.onclick = () => {
          tour?.destroy();
          onNewChat();
        };
        popover.footerButtons.insertBefore(newChat, popover.nextButton);
      },
    });
    tour.drive();
  });

  return () => {
    stopped = true;
    tour?.destroy();
  };
}
