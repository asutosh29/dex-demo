import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Driver } from "driver.js";
import { trpc, type RouterOutputs } from "~/lib/trpc";
import { AddLinkBar } from "./add-link";
import { startTour } from "./tour";

/**
 * The first-visit tour of the dashboard, with the add-link box its first
 * step saves from. Render it once the sidebar's collections have loaded:
 * the tour skips steps whose anchors aren't on the page when it starts.
 * Finishing or closing it marks the tour done for the account.
 */
export function OnboardingTour({
  onboarding,
}: {
  onboarding: RouterOutputs["onboarding"]["get"];
}) {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const finish = trpc.onboarding.finishTour.useMutation({
    onSettled: () => utils.onboarding.get.invalidate(),
  });
  const finishRef = useRef(finish.mutate);
  useEffect(() => {
    finishRef.current = finish.mutate;
  });

  const [showBar, setShowBar] = useState(true);
  const tourRef = useRef<Driver | null>(null);
  const chatId = onboarding.seededChatId;

  useEffect(() => {
    // Unmounting (leaving the page, or React's dev double-run) isn't the
    // user ending the tour, so it doesn't mark it done.
    let unmounting = false;
    const frame = requestAnimationFrame(() => {
      tourRef.current = startTour({
        onTryChat: () =>
          navigate(chatId ? `/chat/${chatId}?tour=chat` : "/chat"),
        onEnd: () => {
          if (unmounting) return;
          setShowBar(false);
          finishRef.current();
        },
      });
    });
    return () => {
      unmounting = true;
      cancelAnimationFrame(frame);
      tourRef.current?.destroy();
    };
  }, [navigate, chatId]);

  if (!showBar) return null;
  return (
    <AddLinkBar
      collectionId={onboarding.welcomeCollectionId ?? undefined}
      onDone={() => {
        setShowBar(false);
        // The next step's anchor is in the sidebar; move on once the bar is gone.
        requestAnimationFrame(() => tourRef.current?.moveNext());
      }}
    />
  );
}
