import type { AccessActor } from "~/services/dex/actor";
import type { McpScope } from "./scopes";

/**
 * Root filter for an MCP tool. Chat and API-key actors keep their inherent
 * scope (`undefined` filter); an OAuth actor is narrowed to the roots granted
 * for this specific scope.
 */
export function mcpRootFilter(
  actor: AccessActor,
  scope: McpScope,
): string[] | undefined {
  return actor.type === "oauth" ? (actor.rootsByScope[scope] ?? []) : undefined;
}
