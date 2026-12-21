/** Runtime-only Code Mode boundary for hosts that must not load Mastra's type graph. */
import { createCodeMode } from "@mastra/core/tools";

export async function resolveRuntimeTransport(name = "auto", options: any = {}): Promise<any> {
  const { resolveCodeModeTransport } = await import("./transport.js");
  return resolveCodeModeTransport(name, options);
}

export function createRuntimeCodeMode(tools: any, transport: any, options: any = {}): any {
  const { id, timeout } = options;
  return createCodeMode({ tools, ...(id ? { id } : {}), ...(timeout ? { timeout } : {}) }, transport);
}
