import { useEffect, useState, type ReactNode } from "react";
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
import { trpc, type RouterOutputs } from "~/lib/trpc";

type Onboarding = RouterOutputs["onboarding"]["get"];
type TaskId = keyof Onboarding["tasks"];

type Task = {
  id: TaskId;
  title: ReactNode;
  description: string;
  /** Where the task gets done: an app path, or a full URL (opens a new tab). */
  to: string;
};

/** Where the folded/open state is kept, so a fold survives reloads. */
const OPEN_KEY = "dex:getting-started-open";

/** How long "You're all set" shows before the finished card retires. */
const RETIRE_AFTER_MS = 2500;

/** Placeholder until the extension has a store listing. */
const EXTENSION_URL = "https://heydex.co";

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

function tasksFor(onboarding: Onboarding, freeLeft: string): Task[] {
  return [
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
      to: onboarding.welcomeCollectionId
        ? `/dashboard/${onboarding.welcomeCollectionId}`
        : "/dashboard",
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
      description:
        "Use your links from Claude, Cursor, Codex or any MCP client.",
      to: "/settings/mcp",
    },
    {
      id: "key",
      title: "Add a model key",
      description: freeLeft,
      to: "/settings/model-keys",
    },
  ];
}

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

function TaskRow({
  task,
  done,
  auto,
  onTick,
}: {
  task: Task;
  done: boolean;
  /** Done from the account's data, so it can't be unticked by hand. */
  auto: boolean;
  onTick: (ticked: boolean) => void;
}) {
  const external = task.to.startsWith("http");
  return (
    <div className="group/task flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/50">
      {/* The circle ticks the task off by hand; the rest opens it. */}
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={auto ? "Done" : done ? "Mark as not done" : "Mark as done"}
        disabled={auto}
        title={auto ? "Done" : undefined}
        onClick={() => onTick(!done)}
        className={cn(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
          done
            ? "border-foreground bg-foreground text-background"
            : "border-muted-foreground/40 hover:border-foreground",
          !auto && "cursor-pointer",
        )}
      >
        {done && <Check className="size-3" strokeWidth={3} />}
      </button>
      <Link
        to={task.to}
        {...(external && { target: "_blank", rel: "noreferrer" })}
        className="flex min-w-0 flex-1 flex-col"
      >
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
      </Link>
    </div>
  );
}

/**
 * The getting-started card above the account pill, for new accounts until
 * they hide it. It opens upward in place, its tasks staggering in. A task
 * ticks itself off from the account's data, or the user ticks it by hand.
 */
export function ChecklistCard() {
  const [open, setOpen] = useState(
    () => localStorage.getItem(OPEN_KEY) !== "false",
  );
  const toggle = () =>
    setOpen((o) => {
      localStorage.setItem(OPEN_KEY, String(!o));
      return !o;
    });
  const [confirming, setConfirming] = useState(false);
  const utils = trpc.useUtils();
  const { data: onboarding } = trpc.onboarding.get.useQuery();
  const { data: free } = trpc.freeAllowance.status.useQuery(undefined, {
    enabled: !!onboarding?.showChecklist,
  });
  const hide = trpc.onboarding.setChecklistHidden.useMutation({
    onSuccess: () => utils.onboarding.get.invalidate(),
  });
  // Ticks show at once; a failed save puts the list back.
  const tick = trpc.onboarding.setTaskTicked.useMutation({
    onMutate: async ({ task, ticked }) => {
      await utils.onboarding.get.cancel();
      const before = utils.onboarding.get.getData();
      utils.onboarding.get.setData(
        undefined,
        (old) =>
          old && {
            ...old,
            ticked: ticked
              ? [...old.ticked.filter((t) => t !== task), task]
              : old.ticked.filter((t) => t !== task),
          },
      );
      return { before };
    },
    onError: (_err, _input, context) =>
      utils.onboarding.get.setData(undefined, context?.before),
    onSettled: () => utils.onboarding.get.invalidate(),
  });

  const { mutate: hideChecklist } = hide;

  // Every task done: show "You're all set" for a moment, then retire the
  // card for good.
  const finished =
    !!onboarding?.showChecklist &&
    (Object.keys(onboarding.tasks) as TaskId[]).every(
      (id) => onboarding.tasks[id] || onboarding.ticked.includes(id),
    );
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(
      () => hideChecklist({ hidden: true }),
      RETIRE_AFTER_MS,
    );
    return () => clearTimeout(t);
  }, [finished, hideChecklist]);

  if (!onboarding?.showChecklist) return null;

  const freeLeft =
    free?.promptsLeft != null && free.promptLimit != null
      ? `${free.promptsLeft} of ${free.promptLimit} free messages left.`
      : "Chat with your own model.";
  const tasks = tasksFor(onboarding, freeLeft);
  const done = new Set<TaskId>(
    tasks
      .map((t) => t.id)
      .filter((id) => onboarding.tasks[id] || onboarding.ticked.includes(id)),
  );
  const count = done.size;
  const allDone = count === tasks.length;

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
                  <TaskRow
                    task={task}
                    done={done.has(task.id)}
                    auto={onboarding.tasks[task.id]}
                    onTick={(ticked) => tick.mutate({ task: task.id, ticked })}
                  />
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
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full flex-col gap-2 p-3 text-left transition-colors hover:bg-muted/40"
      >
        <span className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium">
            {allDone ? "You're all set" : "Getting started"}
          </span>
          <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
            {count}/{tasks.length}
            <ChevronUp
              className={cn(
                "size-3.5 transition-transform",
                !open && "rotate-180",
              )}
            />
          </span>
        </span>
        <Progress done={count} total={tasks.length} />
      </button>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hide getting started?</AlertDialogTitle>
            <AlertDialogDescription>
              {allDone
                ? "You've done everything on the list."
                : `You have ${tasks.length - count} steps left.`}{" "}
              It won't come back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => hide.mutate({ hidden: true })}>
              Hide
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
