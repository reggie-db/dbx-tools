/** Runtime-only Code Mode boundary for hosts that must not load Mastra's type graph. */

type RuntimeTransportName = "auto" | "isolated-vm" | "quickjs";

/**
 * Resolve a Mastra Code Mode transport without exposing Mastra type declarations.
 *
 * The result is the transport resolver's return value: a provider plus transport,
 * or undefined when automatic selection finds no usable provider.
 */
export async function resolveRuntimeTransport(
  name: RuntimeTransportName = "auto",
  options: object = {},
): Promise<unknown> {
  const transport = (await import("./transport.js")) as {
    resolveCodeModeTransport: (name: RuntimeTransportName, options?: object) => Promise<unknown>;
  };
  return transport.resolveCodeModeTransport(name, options);
}

/**
 * Build Code Mode at runtime without exposing Mastra type declarations.
 *
 * `options` is forwarded to `createBudgetedCodeMode` (id, timeout, instruction
 * budgets, logger, log context, and exclude). Returns undefined when no tool
 * is eligible.
 */
export async function createRuntimeCodeMode(
  tools: object,
  transport: unknown,
  options: object = {},
): Promise<unknown> {
  const budget = (await import("./budget.js")) as {
    createBudgetedCodeMode: (tools: object, transport: unknown, options?: object) => unknown;
  };
  return budget.createBudgetedCodeMode(tools, transport, options);
}
