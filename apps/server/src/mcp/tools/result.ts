import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { runTool, type OperationResult } from "~/services/dex/result";

/**
 * Runs a Dex operation through the shared tool wrapper and turns the outcome
 * into an MCP tool result (JSON text content); refusals set `isError`.
 */
export async function runMcpTool(
  tool: string,
  operation: () => Promise<OperationResult<unknown>>,
): Promise<CallToolResult> {
  const result = await runTool(tool, operation);
  const payload = result.ok ? result.data : result.error;
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    ...(result.ok ? {} : { isError: true }),
  };
}
