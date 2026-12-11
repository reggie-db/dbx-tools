import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineTool } from "@databricks/appkit/beta";
import { z } from "zod";
import { STREAMING_TOOL_META_KEY, ToolRegistryPlugin } from "../src/tool-provider.ts";

class StreamingPlugin extends ToolRegistryPlugin {
  protected readonly toolRegistry = {
    generate: Object.assign(
      defineTool({
        description: "Generate with progress.",
        schema: z.strictObject({}),
        execute: async () => "done",
      }),
      {
        mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true, ui: { resourceUri: "ui://generation" } } },
        toModelOutput: (output: unknown) => ({ compact: output }),
      },
    ),
    read: defineTool({
      description: "Read a result.",
      schema: z.strictObject({}),
      execute: async () => "result",
    }),
  };
}

describe("ToolRegistryPlugin metadata", () => {
  it("preserves native MCP capabilities without changing native validation or dispatch", async () => {
    const plugin = new StreamingPlugin({});
    const definitions = plugin.getAgentTools();
    assert.equal(definitions.length, 2);
    const definition = definitions.find(({ name }) => name === "generate");
    assert.ok(definition && "mcp" in definition);
    assert.deepEqual(definition.mcp, {
      _meta: { [STREAMING_TOOL_META_KEY]: true, ui: { resourceUri: "ui://generation" } },
    });
    assert.deepEqual(definition.toModelOutput?.("done"), { compact: "done" });
    assert.equal("mcp" in definitions.find(({ name }) => name === "read")!, false);
    assert.equal(await plugin.executeAgentTool("generate", {}), "done");
    assert.match(String(await plugin.executeAgentTool("generate", null)), /invalid|expected/i);
  });
});
