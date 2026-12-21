/** Runtime-only Code Mode boundary for hosts that must not load Mastra's type graph. */
import { createCodeMode } from "@mastra/core/tools";

/** Resolve a Mastra Code Mode transport without exposing Mastra type declarations. */
export async function resolveRuntimeTransport(name = "auto", options: any = {}): Promise<any> {
  const { resolveCodeModeTransport } = await import("./transport.js");
  return resolveCodeModeTransport(name, options);
}

/** Build Code Mode at runtime without exposing Mastra type declarations. */
export function createRuntimeCodeMode(tools: any, transport: any, options: any = {}): any {
  const { id, timeout } = options;
  return createCodeMode(
    { tools, ...(id ? { id } : {}), ...(timeout ? { timeout } : {}) },
    transport,
  );
}
