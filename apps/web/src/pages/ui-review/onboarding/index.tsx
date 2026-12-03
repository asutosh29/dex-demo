import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { Driver } from "driver.js";
import { cn } from "@repo/ui/lib/utils";
import { authClient } from "~/lib/auth-client";
import { trpc } from "~/lib/trpc";
import { SEED_THREAD_TITLE } from "./chat-tour";
import { DashboardHome, type RecentItem } from "~/pages/dashboard";
import { ChecklistCard, type Stage } from "./checklist";
import { ChatStart, type ChatLayout } from "./chat-start";
import { AddLinkBar, type SaveState } from "./add-link";
import { MOCK_SAVE, SEED_COLLECTION, SEED_ITEMS } from "./seed";
import { ADD_LINK, clearSpotlight, startTour } from "./tour";

type View = "dashboard" | "chat";

/** Resolve once `selector` is in the page (React has rendered it), up to 2s. */
function whenPresent(selector: string) {
  return new Promise<void>((resolve) => {
    const start = Date.now();
    const check = () =>
      document.querySelector(selector) || Date.now() - start > 2000
        ? resolve()
        : requestAnimationFrame(check);
    check();
  });
}

/** The seed links as the feed would return them, newest first. */
const SEED_FEED: RecentItem[] = SEED_ITEMS.map((seed, i) => {
  const at = new Date(Date.now() - i * 60_000);
  return {
    ...seed,
    type: "link",
    searchVector: null,
    creatorId: "dex",
    createdAt: at,
    updatedAt: at,
    collectionTitle: SEED_COLLECTION,
  };
});

/**
 * Prototype of the first-run experience inside the real layout: the real
 * sidebar and header, the real home feed filled with the seed links, the
 * checklist above the account pill, and the guided tour.
 */
export default function OnboardingPrototype() {
  const { data: session } = authClient.useSession();
  const firstName = session?.user.name?.split(" ")[0];

  const [stage, setStage] = useState<Stage>("new");
  const [dismissed, setDismissed] = useState(false);
  // The screen lives in the URL so "Try it" can link straight to it.
  const [params, setParams] = useSearchParams();
  const view: View = params.get("screen") === "chat" ? "chat" : "dashboard";
  const guide = params.get("guide") === "1";
  const setView = (v: View, opts: { guide?: boolean } = {}) =>
    setParams(
      v === "chat" ? { screen: "chat", ...(opts.guide && { guide: "1" }) } : {},
    );

  // The mock save: hidden until the tour's first step shows it.
  const [save, setSave] = useState<SaveState>("hidden");
  const tourRef = useRef<Driver | null>(null);
  useEffect(
    () => () => {
      tourRef.current?.destroy();
      clearSpotlight();
    },
    [],
  );
  const [chatLayout, setChatLayout] = useState<ChatLayout>("bottom");

  // The sidebar renders the slot, and may mount after this page or remount
  // (mobile sheet), so follow it rather than look once.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const find = () => setSlot(document.getElementById("sidebar-footer-slot"));
    find();
    const observer = new MutationObserver(find);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const navigate = useNavigate();
  const { data: threads } = trpc.threads.list.useQuery({});
  const seededChat = threads?.threads.find(
    (t) => t.title === SEED_THREAD_TITLE,
  );

  const tour = () => {
    tourRef.current?.destroy();
    setView("dashboard");
    setDismissed(false);
    // The first step highlights the add-link bar, so show it first.
    setSave("ready");
    void whenPresent(ADD_LINK).then(() => {
      tourRef.current = startTour({
        // "See it work" opens the seeded research chat; without one, a new
        // chat that points at the starter questions.
        onTryChat: () =>
          seededChat
            ? navigate(`/chat/${seededChat.id}?tour=chat`)
            : setView("chat", { guide: true }),
        // Skipped the save? Put the bar away with the tour.
        onEnd: () => setSave((s) => (s === "saved" ? s : "hidden")),
      });
    });
  };

  const onSaved = () => {
    setSave("saved");
    requestAnimationFrame(() => tourRef.current?.moveNext());
  };

  const feed = save === "saved" ? [MOCK_SAVE, ...SEED_FEED] : SEED_FEED;

  return (
    <div className="flex flex-1 flex-col">
      <Controls>
        <button
          type="button"
          onClick={tour}
          className="rounded-md bg-foreground px-2.5 py-1 text-xs text-background hover:opacity-90"
        >
          Start tour
        </button>
        <Switch
          label="Account"
          value={stage}
          options={[
            ["new", "Brand new"],
            ["halfway", "Halfway"],
            ["done", "All done"],
          ]}
          onChange={(s) => {
            setStage(s);
            setDismissed(false);
          }}
        />
        <Switch
          label="Screen"
          value={view}
          options={[
            ["dashboard", "Home"],
            ["chat", "New chat"],
          ]}
          onChange={(v) => {
            clearSpotlight();
            setView(v);
          }}
        />
        {view === "chat" && (
          <Switch
            label="Chat box"
            value={chatLayout}
            options={[
              ["centered", "Centered"],
              ["bottom", "Bottom"],
            ]}
            onChange={setChatLayout}
          />
        )}
        {dismissed && (
          <button
            type="button"
            onClick={() => setDismissed(false)}
            className="text-xs text-muted-foreground underline hover:text-foreground"
          >
            Bring back the checklist
          </button>
        )}
        <Link
          to="/ui"
          className="ml-auto text-xs text-muted-foreground hover:text-foreground"
        >
          ← Chat tool UI
        </Link>
      </Controls>

      {view === "dashboard" ? (
        <DashboardHome
          firstName={firstName}
          totalItems={feed.length}
          totalCollections={2}
          recentItems={feed.slice(0, 3)}
        >
          {save !== "hidden" && save !== "saved" && (
            <AddLinkBar
              state={save}
              onSave={() => setSave("saving")}
              onSaved={onSaved}
            />
          )}
        </DashboardHome>
      ) : (
        <ChatStart
          name={firstName ?? "there"}
          layout={chatLayout}
          guide={guide}
        />
      )}

      {slot &&
        !dismissed &&
        createPortal(
          <ChecklistCard stage={stage} onDismiss={() => setDismissed(true)} />,
          slot,
        )}
    </div>
  );
}

function Controls({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4 border-y border-dashed bg-muted/30 px-4 py-2">
      <span className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
        Onboarding prototype
      </span>
      {children}
    </div>
  );
}

function Switch<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex rounded-md border p-0.5">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={cn(
              "rounded px-2 py-0.5 transition-colors",
              v === value
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
