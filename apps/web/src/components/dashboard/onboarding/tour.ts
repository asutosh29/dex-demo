import { driver, type DriveStep, type Driver, type Side } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";

const LOOK = {
  popoverClass: "dex-tour",
  overlayOpacity: 0.6,
  stagePadding: 6,
  stageRadius: 8,
} as const;

const CHATS_TAB = '[data-tour="chats-tab"]';
export const ADD_LINK = '[data-tour="add-link"]';

/** Steps that need data the account may not have; dropped when missing. */
const OPTIONAL = new Set(['[data-tour="shared"]']);

/* The four pillars, one step each: save, organise, share, ask. */
const STEPS: DriveStep[] = [
  {
    element: ADD_LINK,
    // The box is live: Enter runs the save, and the page moves the tour on.
    disableActiveInteraction: false,
    popover: {
      title: "Save a link",
      description:
        "Press Enter to save this one. Dex reads the page and writes the summary and tags. In a collection, <kbd>Shift</kbd> <kbd>A</kbd> opens this box.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="private"]',
    popover: {
      title: "Collections",
      description:
        "Group links into collections, and collections into sub-collections. <b>Welcome to Dex</b> has one inside it.",
      side: "right",
      align: "start",
    },
  },
  {
    element: '[data-tour="shared"]',
    popover: {
      title: "Shared collections",
      description:
        "Everyone in a shared collection can add to it. Dex shared <b>Dex Picks</b> with you.",
      side: "right",
      align: "start",
    },
  },
  {
    element: CHATS_TAB,
    popover: {
      title: "Ask Dex",
      description:
        "Chat answers from your links, and can search the web and save what it finds.",
      side: "right",
      align: "start",
    },
  },
];

/**
 * The four-step tour of the home. The page calls moveNext() once the
 * mock save on the first step finishes.
 */
export function startTour({
  onTryChat,
  onEnd,
}: {
  onTryChat: () => void;
  onEnd: () => void;
}): Driver {
  const steps = STEPS.filter(
    (s) =>
      typeof s.element !== "string" ||
      !OPTIONAL.has(s.element) ||
      document.querySelector(s.element),
  );

  const tour = driver({
    ...LOOK,
    // Highlighted sidebar links stay put: a click mid-tour would leave the page.
    disableActiveInteraction: true,
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: "Done",
    steps,
    onDestroyed: onEnd,
    onPopoverRender: (popover, { state }) => {
      const i = state.activeIndex ?? -1;
      // The add-link bar goes once the link is saved; no going back to it.
      const prev = steps[i - 1]?.element;
      if (typeof prev === "string" && !document.querySelector(prev)) {
        popover.previousButton.style.display = "none";
      }
      if (steps[i]?.element !== CHATS_TAB) return;
      const tryIt = document.createElement("button");
      tryIt.textContent = "See it work";
      tryIt.className = "dex-tour-primary";
      tryIt.onclick = () => {
        tour.destroy();
        onTryChat();
      };
      // "See it work" leads; Done becomes the secondary button.
      // (driver.js finds it by its class, so restyle it rather than remove it.)
      popover.nextButton.classList.add("dex-tour-secondary");
      popover.footerButtons.appendChild(tryIt);
    },
  });

  tour.drive();
  return tour;
}

let spot: Driver | null = null;

/** Highlight one element with a note, outside the step-by-step tour. */
export function spotlight({
  element,
  title,
  description,
  side = "top",
}: {
  element: string;
  title: string;
  description: string;
  side?: Side;
}) {
  spot?.destroy();
  spot = driver(LOOK);
  spot.highlight({
    element,
    popover: { title, description, side, align: "end", showButtons: ["close"] },
  });
}

export function clearSpotlight() {
  spot?.destroy();
  spot = null;
}
