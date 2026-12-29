/**
 * Build Code Mode over a tool set within an instruction budget.
 *
 * Generated `external_*` declarations are part of the model's instructions, so
 * a large catalog is bounded: a tool with an oversized contract is kept
 * direct-only, and tools are added until the total budget is reached.
 *
 * @module
 */
import { type Logger, log } from "@dbx-tools/shared-core";
import type { ToolsInput } from "@mastra/core/agent";
import { createCodeMode, type CodeModeConfig, type CodeModeTransport } from "@mastra/core/tools";

/** Maximum generated Code Mode contract retained in one agent instruction. */
export const CODE_MODE_INSTRUCTION_CHARACTER_BUDGET = 120_000;

/** Maximum generated Code Mode contract attributable to one tool. */
export const CODE_MODE_TOOL_INSTRUCTION_CHARACTER_BUDGET = 24_000;

/**
 * True when a Mastra or AI SDK tool can pause for human approval, including
 * per-call predicates. Those run only in the agent loop, so Code Mode, which
 * calls `execute` directly, would skip them.
 */
export function isApprovalGatedTool(tool: unknown): boolean {
  if (!tool || typeof tool !== "object") return false;
  const { requireApproval, needsApproval, needsApprovalFn } = tool as Record<string, unknown>;
  return [requireApproval, needsApproval, needsApprovalFn].some(
    (gate) => gate === true || typeof gate === "function",
  );
}

/** True when a value is a tool with an `execute` function. */
export function isExecutableTool(tool: unknown): boolean {
  return (
    typeof tool === "object" &&
    tool !== null &&
    "execute" in tool &&
    typeof (tool as { execute?: unknown }).execute === "function"
  );
}

/** Options for {@link createBudgetedCodeMode}. */
export interface BudgetedCodeModeOptions extends Pick<CodeModeConfig, "id" | "timeout"> {
  /** Extra tools to keep out of Code Mode, such as streaming tools. */
  exclude?: (tool: unknown, name: string) => boolean;
  /** Total instruction budget in characters. Defaults to {@link CODE_MODE_INSTRUCTION_CHARACTER_BUDGET}. */
  instructionBudget?: number;
  /** Per-tool instruction budget in characters. Defaults to {@link CODE_MODE_TOOL_INSTRUCTION_CHARACTER_BUDGET}. */
  toolInstructionBudget?: number;
  logger?: Logger;
  /** Context added to the exclusion log entry. */
  logContext?: Record<string, unknown>;
}

/** Code Mode tool, instructions, and the tool partition {@link createBudgetedCodeMode} chose. */
export interface BudgetedCodeMode extends ReturnType<typeof createCodeMode> {
  /** Names kept direct-only: not executable, approval-gated, excluded, or over budget. */
  readonly directOnly: readonly string[];
  /** Names callable as `external_*` inside `execute_typescript`. */
  readonly included: readonly string[];
}

/**
 * Create Code Mode over the eligible tools within the instruction budget.
 *
 * Returns `undefined` when no tool is eligible. Approval-gated tools are never
 * included, so native human approval cannot be bypassed through code.
 */
export function createBudgetedCodeMode(
  tools: ToolsInput,
  transport: CodeModeTransport | undefined,
  options: BudgetedCodeModeOptions = {},
): BudgetedCodeMode | undefined {
  const logger = options.logger ?? log.logger("code-mode:budget");
  const total = options.instructionBudget ?? CODE_MODE_INSTRUCTION_CHARACTER_BUDGET;
  const perTool = options.toolInstructionBudget ?? CODE_MODE_TOOL_INSTRUCTION_CHARACTER_BUDGET;
  const directOnly: string[] = [];
  const executable: Array<[string, ToolsInput[string]]> = [];
  for (const [name, tool] of Object.entries(tools)) {
    if (!isExecutableTool(tool) || isApprovalGatedTool(tool) || options.exclude?.(tool, name)) {
      directOnly.push(name);
      continue;
    }
    executable.push([name, tool]);
  }
  if (executable.length === 0) return undefined;

  const { id, timeout } = options;
  const create = (selected: ToolsInput) =>
    createCodeMode(
      {
        tools: selected,
        ...(id !== undefined ? { id } : {}),
        ...(timeout !== undefined ? { timeout } : {}),
      },
      transport,
    );

  const baseCharacters = create({}).instructions.length;
  let usedCharacters = baseCharacters;
  const selected: Array<[string, ToolsInput[string]]> = [];
  for (const [name, tool] of executable) {
    const cost = Math.max(0, create({ [name]: tool }).instructions.length - baseCharacters);
    if (cost > perTool || usedCharacters + cost > total) {
      directOnly.push(name);
      continue;
    }
    selected.push([name, tool]);
    usedCharacters += cost;
  }
  if (selected.length === 0) return undefined;

  let codeMode = create(Object.fromEntries(selected));
  // Per-tool costs are approximate because shared declarations are generated once.
  while (codeMode.instructions.length > total && selected.length > 1) {
    directOnly.push(selected.pop()![0]);
    codeMode = create(Object.fromEntries(selected));
  }
  if (directOnly.length > 0) {
    logger.info("tools kept direct-only for Code Mode", {
      ...options.logContext,
      directOnly,
      includedToolCount: selected.length,
      instructionCharacters: codeMode.instructions.length,
    });
  }
  return { ...codeMode, directOnly, included: selected.map(([name]) => name) };
}
