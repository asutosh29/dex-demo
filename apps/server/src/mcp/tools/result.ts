import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { OperationResult } from "~/services/dex/result";

/** Turns an operation result into an MCP tool result (JSON text content). */
export function toMcpResult(result: OperationResult<unknown>): CallToolResult {
  const payload = result.ok ? result.data : result.error;
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    ...(result.ok ? {} : { isError: true }),
  };
}
