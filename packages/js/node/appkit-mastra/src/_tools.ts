/** Properties shared by the tool shapes an agent accepts. @module */
/** A tool's own id, or the key it is registered under. */
export function toolId(tool: unknown, fallback: string): string {
  const id = tool && typeof tool === "object" ? (tool as { id?: unknown }).id : undefined;
  return typeof id === "string" && id ? id : fallback;
}
