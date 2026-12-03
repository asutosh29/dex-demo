import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/ui/components/ui/alert-dialog";
import { Check, ChevronUp, X } from "@repo/ui/icons";
import { cn } from "@repo/ui/lib/utils";
import { Link } from "react-router-dom";
import { useUserCollections } from "~/lib/hooks/use-user-collections";
import { SEED_COLLECTION } from "./seed";

/** How far through the checklist the mock account is. */
export type Stage = "new" | "halfway" | "done";

type Task = {
  id: string;
  title: ReactNode;
  description: string;
  /** Where the task gets done: an app path, or a full URL (opens a new tab). */
  to: string;
};

/** Placeholder until the extension has a store listing. */
const EXTENSION_URL = "https://heydex.co";

/* The free allowance shown under "Add a model key" (mock numbers). */
const FREE_LEFT = 18;
const FREE_TOTAL = 25;

const AgentLogos = () => (
  <span className="ml-1 inline-flex translate-y-0.5 items-center gap-1 whitespace-nowrap">
    {[
      ["claude.ai", "Claude"],
      ["cursor.com", "Cursor"],
      ["openai.com", "Codex"],
    ].map(([site, name]) => (
      <img
        key={site}
        src={`https://www.google.com/s2/favicons?domain=${site}&sz=32`}
        alt={name}
        title={name}
        className="size-3.5 rounded-sm"
      />
    ))}
  </span>
);

const TASKS: Task[] = [
  {
    id: "ask",
    title: "Ask Dex a question",
    description: "Chat answers from everything you've saved.",
    to: "/chat",
  },
  {
    id: "save",
    title: "Save your own link",
    description: "Paste any URL into a collection.",
    // Swapped for the Welcome to Dex collection when the account has one.
    to: "/dashboard",
  },
  {
    id: "extension",
    title: "Install the extension",
    description: "Save the page you're on in one click.",
    to: EXTENSION_URL,
  },
  {
    id: "agent",
    title: (
      <>
        Connect your agent <AgentLogos />
      </>
    ),
    description: "Use your links from Claude, Cursor, Codex or any MCP client.",
    to: "/settings/mcp",
  },
  {
    id: "key",
    title: "Add a model key",
    description: `${FREE_LEFT} of ${FREE_TOTAL} free messages left.`,
    to: "/settings/model-keys",
  },
];

/** Which tasks the account has done at each stage (worked out from data). */
const DONE_AT: Record<Stage, string[]> = {
  new: [],
  halfway: ["ask", "save"],
  done: TASKS.map((t) => t.id),
};

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="flex gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-1 flex-1 rounded-full transition-colors",
            i < done ? "bg-foreground" : "bg-muted-foreground/25",
          )}
        />
      ))}
    </div>
  );
}

function TaskRow({ task, done }: { task: Task; done: boolean }) {
  const external = task.to.startsWith("http");
  return (
    <Link
      to={task.to}
      {...(external && { target: "_blank", rel: "noreferrer" })}
      className="group/task flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/50"
    >
      <span
        className={cn(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
          done
            ? "border-foreground bg-foreground text-background"
            : "border-muted-foreground/40",
        )}
      >
        {done && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn(
            "text-sm",
            done && "text-muted-foreground line-through",
          )}
        >
          {task.title}
        </span>
        {/* The detail line only shows on hover, for open tasks. */}
        {!done && (
          <span className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 group-hover/task:grid-rows-[1fr]">
            <span className="block min-h-0 overflow-hidden text-xs text-muted-foreground">
              <span className="block pt-0.5">{task.description}</span>
            </span>
          </span>
        )}
      </span>
    </Link>
  );
}

/**
 * The getting-started card above the account pill. It opens upward in
 * place, its tasks staggering in; each ticks itself off from the
 * account's data.
 */
export function ChecklistCard({
  stage,
  onDismiss,
}: {
  stage: Stage;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const done = new Set(DONE_AT[stage]);
  const count = done.size;
  const allDone = count === TASKS.length;

  // "Save your own link" goes to Welcome to Dex, where Shift+A works.
  const { data: collections } = useUserCollections();
  const welcome = collections?.find((c) => c.title === SEED_COLLECTION);
  const tasks = TASKS.map((t) =>
    t.id === "save" && welcome ? { ...t, to: `/dashboard/${welcome.id}` } : t,
  );

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border bg-background/40">
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="tasks"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="relative overflow-hidden border-b"
          >
            <motion.ul
              className="flex flex-col gap-0.5 p-1.5"
              initial="hidden"
              animate="shown"
              variants={{
                shown: { transition: { staggerChildren: 0.04 } },
              }}
            >
              {tasks.map((task) => (
                <motion.li
                  key={task.id}
                  variants={{
                    hidden: { opacity: 0, y: 6 },
                    shown: { opacity: 1, y: 0 },
                  }}
                >
                  <TaskRow task={task} done={done.has(task.id)} />
                </motion.li>
              ))}
            </motion.ul>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              aria-label="Hide getting started"
              className="absolute top-2 right-2 flex size-5 items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full flex-col gap-2 p-3 text-left transition-colors hover:bg-muted/40"
      >
        <span className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium">
            {allDone ? "You're all set" : "Getting started"}
          </span>
          <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
            {count}/{TASKS.length}
            <ChevronUp
              className={cn(
                "size-3.5 transition-transform",
                !open && "rotate-180",
              )}
            />
          </span>
        </span>
        <Progress done={count} total={TASKS.length} />
      </button>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hide getting started?</AlertDialogTitle>
            <AlertDialogDescription>
              {allDone
                ? "You've done everything on the list."
                : `You have ${TASKS.length - count} steps left.`}{" "}
              You can bring it back from the account menu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={onDismiss}>Hide</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
