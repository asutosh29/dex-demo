import type {
  ProcessInputStepArgs,
  ProcessInputStepResult,
  Processor,
} from "@mastra/core/processors";

type Steps = ProcessInputStepArgs["steps"];

/** A tool call made in this run, in order, with whether it failed. */
type CallRecord = {
  toolName: string;
  input: unknown;
  key: string;
  failure?: string;
};

type GuardState = {
  /** Call keys already warned about, so each message is sent once. */
  warned?: Set<string>;
  finalized?: Set<string>;
  /** Index of the first call of the streak already noted. */
  notedStreak?: number;
};

const TAG = "repeat-failure-guard";

/** Failures of the same call before the warning. */
const WARN_AT = 2;
/** Failures of the same call before the final message and the block. */
const BLOCK_AT = 3;
/** Calls in a row to one tool (any arguments, any outcome) before the note. */
const STREAK_CAP = 10;

/**
 * Stops the Dex agent looping on a failing tool call, within one run (one
 * user message). It reads the run's completed steps before each model call,
 * keys every tool call by tool name and canonical arguments, and:
 *
 * - after the same call fails twice, tells the model what failed and to
 *   change approach or tell the user;
 * - after a third failure, sends a final strict message and blocks that call
 *   for the rest of the run (other arguments still run);
 * - after about ten calls in a row to one tool, tells the model to stop and
 *   report back.
 *
 * A failure is either a thrown tool error or the `{ error: { code, message } }`
 * output every Dex tool returns when it refuses. Tools stay stateless; the
 * guard's memory is the run's own steps.
 */
export class RepeatFailureGuardProcessor implements Processor {
  readonly id = TAG;

  processInputStep({
    steps,
    state,
    messageList,
    tools,
  }: ProcessInputStepArgs): ProcessInputStepResult {
    const guard = state as GuardState;
    const warned = (guard.warned ??= new Set());
    const finalized = (guard.finalized ??= new Set());

    const calls = callsIn(steps);
    const failures = new Map<string, CallRecord[]>();
    for (const call of calls) {
      if (call.failure === undefined) continue;
      const list = failures.get(call.key) ?? [];
      list.push(call);
      failures.set(call.key, list);
    }

    for (const [key, list] of failures) {
      const last = list[list.length - 1]!;
      if (list.length >= BLOCK_AT && !finalized.has(key)) {
        finalized.add(key);
        messageList.addSystem(finalMessage(last, list.length), TAG);
      } else if (list.length >= WARN_AT && !warned.has(key)) {
        warned.add(key);
        messageList.addSystem(warningMessage(last), TAG);
      }
    }

    const streak = trailingStreak(calls);
    if (
      streak &&
      streak.length >= STREAK_CAP &&
      guard.notedStreak !== streak.start
    ) {
      guard.notedStreak = streak.start;
      messageList.addSystem(streakMessage(streak.toolName, streak.length), TAG);
    }

    if (finalized.size === 0 || !tools) return { messageList };
    return { messageList, tools: withBlockedCalls(tools, finalized) };
  }
}

type Execute = (input: unknown, ...rest: unknown[]) => unknown;
type ExecutableTool = { execute: Execute };

const hasExecute = (tool: unknown): tool is ExecutableTool =>
  isObject(tool) && typeof tool.execute === "function";

/**
 * This step's tools, with each tool that has a blocked call replaced by a
 * copy that refuses those exact arguments (as a tool error, without running
 * the tool) and runs anything else as usual. The tools themselves are
 * untouched; the copies live for this step only.
 */
function withBlockedCalls(
  tools: Record<string, unknown>,
  blocked: ReadonlySet<string>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [name, tool] of Object.entries(tools)) {
    const prefix = `${name}:`;
    const blocksThisTool = [...blocked].some((key) => key.startsWith(prefix));
    if (!blocksThisTool || !hasExecute(tool)) {
      result[name] = tool;
      continue;
    }
    const execute = tool.execute.bind(tool);
    result[name] = {
      ...tool,
      execute: (input: unknown, ...rest: unknown[]) =>
        blocked.has(`${name}:${canonicalJson(input)}`)
          ? blockedOutput(name)
          : execute(input, ...rest),
    };
  }
  return result;
}

function streakMessage(toolName: string, count: number) {
  return `You have called ${toolName} ${count} times in a row in this turn. Stop calling it: report back to the user with what you have so far and ask how to continue.`;
}

const blockedOutput = (toolName: string) => ({
  error: {
    code: "REPEATED_FAILURE",
    message: `This ${toolName} call already failed 3 times with these arguments in this turn and was not run. Use different arguments or another approach, or tell the user what went wrong.`,
  },
});

/** The run's latest calls that all went to one tool. */
function trailingStreak(calls: CallRecord[]) {
  const last = calls[calls.length - 1];
  if (!last) return undefined;
  let start = calls.length - 1;
  while (start > 0 && calls[start - 1]!.toolName === last.toolName) start -= 1;
  return { toolName: last.toolName, start, length: calls.length - start };
}

function callsIn(steps: Steps): CallRecord[] {
  const calls: CallRecord[] = [];
  for (const step of steps) {
    for (const part of step.content) {
      if (part.type === "tool-result") {
        calls.push(record(part.toolName, part.input, failureOf(part.output)));
      } else if (part.type === "tool-error") {
        calls.push(record(part.toolName, part.input, describe(part.error)));
      }
    }
  }
  return calls;
}

function record(
  toolName: string,
  input: unknown,
  failure: string | undefined,
): CallRecord {
  return {
    toolName,
    input,
    key: `${toolName}:${canonicalJson(input)}`,
    failure,
  };
}

/**
 * Why a tool result is a failure, or undefined if it isn't. Results in the
 * run's steps may be raw tool output or model-output wrappers
 * (`{ type: "json" | "error-json" | "error-text", value }`).
 */
function failureOf(output: unknown): string | undefined {
  if (
    isObject(output) &&
    typeof output.type === "string" &&
    "value" in output
  ) {
    if (output.type === "error-text" || output.type === "error-json") {
      return failureOf(output.value) ?? describe(output.value);
    }
    if (output.type === "json") return failureOf(output.value);
  }
  return errorPayloadOf(output);
}

/** The `{ error: { code, message } }` a Dex tool returns, as text. */
function errorPayloadOf(output: unknown): string | undefined {
  if (!isObject(output) || !isObject(output.error)) return undefined;
  const { code, message } = output.error;
  if (typeof code !== "string") return undefined;
  return typeof message === "string" ? `${code}: ${message}` : code;
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return errorPayloadOf({ error }) ?? canonicalJson(error);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** JSON with object keys sorted, so argument order doesn't change the key. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    isObject(v) && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}

const callText = (call: CallRecord) =>
  `${call.toolName} with ${canonicalJson(call.input)}`;

function warningMessage(call: CallRecord) {
  return [
    `The tool call ${callText(call)} has failed twice in this turn.`,
    `Last error: ${call.failure}.`,
    "Don't call it again with these values. Change your approach (different arguments, a different tool) or tell the user what went wrong.",
  ].join(" ");
}

function finalMessage(call: CallRecord, count: number) {
  return [
    `STOP: the tool call ${callText(call)} has failed ${count} times in this turn and is now blocked for the rest of it.`,
    `Last error: ${call.failure}.`,
    "Do not retry it. Use a different approach or explain the problem to the user now.",
  ].join(" ");
}
