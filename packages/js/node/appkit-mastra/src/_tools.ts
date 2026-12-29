/** Properties shared by the tool shapes an agent accepts. @module */
import { isApprovalGatedTool } from "@dbx-tools/mastra-code-mode";

/**
 * Whether a tool can pause for approval, including per-call predicates. Mastra
 * evaluates those only in the agent loop, so a caller that runs `execute`
 * directly would skip them.
 */
export function hasApprovalGate(tool: unknown): boolean {
  if (isApprovalGatedTool(tool)) return true;
  if (!tool || typeof tool !== "object") return false;
  const { requireApproval, needsApproval, needsApprovalFn } = tool as Record<string, unknown>;
  return (
    needsApproval === true ||
    [requireApproval, needsApproval, needsApprovalFn].some((gate) => typeof gate === "function")
  );
}

/** A tool's own id, or the key it is registered under. */
export function toolId(tool: unknown, fallback: string): string {
  const id = tool && typeof tool === "object" ? (tool as { id?: unknown }).id : undefined;
  return typeof id === "string" && id ? id : fallback;
}
