import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { createBudgetedCodeMode, isApprovalGatedTool, isExecutableTool } from "../src/budget.ts";

const tool = (id: string, extra: Record<string, unknown> = {}, description = `Run ${id}`) =>
  createTool({
    id,
    description,
    inputSchema: z.object({ value: z.string() }),
    outputSchema: z.object({ value: z.string() }),
    execute: async ({ value }) => ({ value }),
    ...extra,
  });

describe("createBudgetedCodeMode", () => {
  it("includes executable tools as external functions", () => {
    const codeMode = createBudgetedCodeMode(
      { echo: tool("echo"), reverse: tool("reverse") },
      undefined,
    );
    assert.ok(codeMode);
    assert.deepEqual([...codeMode.included].sort(), ["echo", "reverse"]);
    assert.deepEqual(codeMode.directOnly, []);
    assert.match(codeMode.instructions, /external_echo/);
    assert.equal(codeMode.tool.id, "execute_typescript");
  });

  it("keeps approval-gated, non-executable and excluded tools direct-only", () => {
    const codeMode = createBudgetedCodeMode(
      {
        ok: tool("ok"),
        gated: tool("gated", { requireApproval: true }),
        inert: { id: "inert", description: "no execute" } as never,
        streaming: tool("streaming"),
      },
      undefined,
      { exclude: (_tool, name) => name === "streaming" },
    );
    assert.deepEqual(codeMode?.included, ["ok"]);
    assert.deepEqual([...(codeMode?.directOnly ?? [])].sort(), ["gated", "inert", "streaming"]);
    assert.doesNotMatch(codeMode!.instructions, /external_gated/);
  });

  it("keeps a tool whose contract exceeds the per-tool budget direct-only", () => {
    const large = tool("large", {}, "x".repeat(5_000));
    const codeMode = createBudgetedCodeMode({ small: tool("small"), large }, undefined, {
      toolInstructionBudget: 2_000,
    });
    assert.deepEqual(codeMode?.included, ["small"]);
    assert.deepEqual(codeMode?.directOnly, ["large"]);
  });

  it("stops adding tools at the total budget", () => {
    const tools = Object.fromEntries(
      Array.from({ length: 6 }, (_, index) => [
        `t${index}`,
        tool(`t${index}`, {}, "d".repeat(400)),
      ]),
    );
    const unconstrained = createBudgetedCodeMode(tools, undefined);
    assert.equal(unconstrained?.included.length, 6);
    const constrained = createBudgetedCodeMode(tools, undefined, {
      instructionBudget: unconstrained!.instructions.length - 300,
    });
    assert.ok(constrained);
    assert.ok(constrained.included.length < 6);
    assert.ok(constrained.directOnly.length > 0);
    assert.ok(constrained.instructions.length <= unconstrained!.instructions.length);
  });

  it("returns undefined when nothing is eligible", () => {
    assert.equal(
      createBudgetedCodeMode({ gated: tool("gated", { requireApproval: true }) }, undefined),
      undefined,
    );
    assert.equal(createBudgetedCodeMode({}, undefined), undefined);
  });

  it("applies the configured id", () => {
    assert.equal(
      createBudgetedCodeMode({ echo: tool("echo") }, undefined, { id: "run_code" })?.tool.id,
      "run_code",
    );
  });

  it("classifies tools", () => {
    assert.equal(isApprovalGatedTool({ requireApproval: true }), true);
    assert.equal(isApprovalGatedTool({ requireApproval: () => false }), true);
    assert.equal(isApprovalGatedTool({ needsApproval: true }), true);
    assert.equal(isApprovalGatedTool({ needsApprovalFn: () => false }), true);
    assert.equal(isApprovalGatedTool({ requireApproval: false, needsApproval: false }), false);
    assert.equal(isApprovalGatedTool(null), false);
    assert.equal(isExecutableTool({ execute: () => undefined }), true);
    assert.equal(isExecutableTool({}), false);
  });
});
