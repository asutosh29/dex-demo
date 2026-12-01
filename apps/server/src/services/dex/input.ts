import { invalidInput } from "~/services/errors";

/*
 * Input checks for the Dex tools. The tools' schemas only fix the JSON types,
 * so every rule below is checked here and refused as `INVALID_INPUT` with a
 * message that states the rule, the same way for the agent and MCP. Each
 * check returns the value to use (trimmed, normalised or de-duplicated).
 */

export const MAX_TITLE_LENGTH = 100;
export const MAX_QUERY_LENGTH = 200;
export const MAX_IDS_PER_CALL = 5;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Shortens a value echoed back in a message. */
function shown(value: string) {
  return value.length > 60 ? `${value.slice(0, 57)}...` : value;
}

/** A collection ID: `field` names the input, e.g. `collectionId`. */
export function checkCollectionId(field: string, value: string): string {
  const id = value.trim();
  if (!UUID.test(id)) {
    throw invalidInput(
      `${field} must be an ID returned by view_collections, not a title. Got "${shown(value)}".`,
    );
  }
  return id;
}

/** 1 to 5 item IDs; duplicates are dropped before counting. */
export function checkItemIds(field: string, values: string[]): string[] {
  const ids = [...new Set(values.map((v) => v.trim()))];
  if (ids.length === 0 || ids.length > MAX_IDS_PER_CALL) {
    throw invalidInput(
      `${field} takes 1 to ${MAX_IDS_PER_CALL} distinct IDs per call; got ${ids.length}. Split them across several calls.`,
    );
  }
  const notIds = ids.filter((id) => !UUID.test(id));
  if (notIds.length > 0) {
    throw invalidInput(
      `${field} must hold item IDs returned by search_items or get_collection_items, not titles or URLs. Not IDs: ${notIds.map((v) => `"${shown(v)}"`).join(", ")}.`,
    );
  }
  return ids;
}

/**
 * A whole number from `min` to `max`, or `undefined` when not given. Null
 * means not given: models on an OpenAI-style schema pass null for an unused
 * optional field.
 */
export function checkBounds(
  field: string,
  value: number | null | undefined,
  min: number,
  max: number,
): number | undefined {
  if (value == null) return undefined;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw invalidInput(
      `${field} must be a whole number from ${min} to ${max}. Got ${value}.`,
    );
  }
  return value;
}

/**
 * A full http(s) URL, scheme included. Nothing is guessed: a bare host and
 * path ("example.com/page") or another scheme is refused, so the agent
 * passes the exact address.
 */
export function checkUrl(field: string, value: string): string {
  const url = value.trim();
  if (!/^https?:\/\//i.test(url) || !isParsableUrl(url)) {
    throw invalidInput(
      `${field} must be a full URL starting with http:// or https://, such as https://example.com/page. Got "${shown(value)}".`,
    );
  }
  return url;
}

function isParsableUrl(value: string) {
  try {
    return new URL(value).hostname.length > 0;
  } catch {
    return false;
  }
}

/** Trimmed text, non-blank and at most `max` characters. */
function checkText(
  field: string,
  value: string,
  max: number,
  hint: string,
): string {
  const text = value.trim();
  if (text.length === 0) {
    throw invalidInput(`${field} must not be blank. ${hint}`);
  }
  if (text.length > max) {
    throw invalidInput(
      `${field} must be at most ${max} characters; got ${text.length}. ${hint}`,
    );
  }
  return text;
}

export const checkTitle = (field: string, value: string): string =>
  checkText(field, value, MAX_TITLE_LENGTH, "Use a short, descriptive title.");

export const checkQuery = (field: string, value: string): string =>
  checkText(
    field,
    value,
    MAX_QUERY_LENGTH,
    "Pass a few keywords that describe what to find.",
  );
