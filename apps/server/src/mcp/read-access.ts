import type { ReadOperationActor } from "~/services/dex/actor";
import type { McpReadScope } from "./scopes";

/**
 * Root filter for an MCP read tool. Chat and API-key actors keep their
 * inherent scope (`undefined` filter); an OAuth actor is narrowed to the roots
 * granted for this specific read scope.
 */
export function mcpRootFilter(
  actor: ReadOperationActor,
  scope: McpReadScope,
): string[] | undefined {
  return actor.type === "oauth" ? (actor.rootsByScope[scope] ?? []) : undefined;
}
