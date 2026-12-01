import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { chatScroll } from "~/lib/chat/scroll-memory";

/** The nearest ancestor that scrolls vertically. */
function scrollParent(element: HTMLElement | null): HTMLElement | null {
  let node = element?.parentElement ?? null;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
    node = node.parentElement;
  }
  return null;
}

/** Within this many px of the end counts as reading at the bottom. */
const AT_BOTTOM = 70;

/**
 * Sits at the top of a Conversation's content. It opens the thread where
 * the reader left it this visit, else at the bottom; and when the reader
 * scrolls near the top it asks for older messages, keeping whatever they
 * were looking at in place while those are added above it.
 *
 * `hiddenCount` is how many older messages are still hidden. A thread that
 * restores a position must also be given `initial={false}` on its
 * Conversation, so StickToBottom doesn't scroll it to the end.
 */
export function LoadOlderMessages({
  chatId,
  hiddenCount,
  onLoadMore,
}: {
  chatId: string;
  hiddenCount: number;
  onLoadMore: () => void;
}) {
  const markerRef = useRef<HTMLDivElement>(null);
  const pending = useRef<{ height: number; top: number } | null>(null);
  // The latest hidden count, for the scroll listener to save with a position.
  const hidden = useRef(hiddenCount);
  useLayoutEffect(() => {
    hidden.current = hiddenCount;
  }, [hiddenCount]);
  // Found from the DOM: the Conversation's own scroll ref is attached after
  // this child's layout effects run, too late for the first paint.
  const scroller = useCallback(() => scrollParent(markerRef.current), []);

  // Open where the reader left this thread, else at the bottom, before the
  // first paint. StickToBottom's own initial scroll lands a frame later,
  // which briefly shows the top of the thread (and would trip the
  // load-more trigger below).
  useLayoutEffect(() => {
    const el = scroller();
    if (!el) return;
    // We restore the position ourselves; the browser's own scroll anchoring
    // would shift it a second time.
    el.style.overflowAnchor = "none";
    el.scrollTop = chatScroll.get(chatId)?.top ?? el.scrollHeight;
  }, [scroller, chatId]);

  // Remember where the reader is, to come back to it. At the bottom there's
  // nothing to remember: the thread opens there anyway.
  useEffect(() => {
    const el = scroller();
    if (!el) return;
    const save = () => {
      const atBottom =
        el.scrollHeight - el.scrollTop - el.clientHeight < AT_BOTTOM;
      if (atBottom) chatScroll.clear(chatId);
      else
        chatScroll.set(chatId, {
          top: el.scrollTop,
          hiddenCount: hidden.current,
        });
    };
    el.addEventListener("scroll", save, { passive: true });
    return () => el.removeEventListener("scroll", save);
  }, [scroller, chatId]);

  useEffect(() => {
    const marker = markerRef.current;
    const el = scroller();
    if (!marker || !el || hiddenCount === 0) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || pending.current) return;
        pending.current = { height: el.scrollHeight, top: el.scrollTop };
        onLoadMore();
      },
      // Start loading a little before the reader reaches the very top.
      { root: el, rootMargin: "400px 0px 0px 0px" },
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, [scroller, hiddenCount, onLoadMore]);

  // After the older messages render, move the scroll down by exactly the
  // height they added, so the view doesn't jump.
  useLayoutEffect(() => {
    const el = scroller();
    const saved = pending.current;
    if (!el || !saved) return;
    el.scrollTop = saved.top + (el.scrollHeight - saved.height);
    pending.current = null;
  }, [hiddenCount, scroller]);

  return <div ref={markerRef} aria-hidden className="h-px w-full shrink-0" />;
}
