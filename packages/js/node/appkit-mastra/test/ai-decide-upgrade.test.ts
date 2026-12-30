import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AI_DECIDE_UPGRADE_TOOL } from "@dbx-tools/shared-model-gateway";
import type { ProcessInputStepArgs } from "@mastra/core/processors";
import { MASTRA_THREAD_ID_KEY, RequestContext } from "@mastra/core/request-context";

import { aiDecideUpgradeProcessor } from "../src/_ai-decide-upgrade.ts";
import { MASTRA_MODEL_OVERRIDE_KEY, MASTRA_MODEL_ROUTE_KEY } from "../src/serving.ts";

const processor = aiDecideUpgradeProcessor({});

async function toolsFor(context: RequestContext): Promise<string[]> {
  const result = await processor.processInputStep!({
    tools: { existing: {} },
    requestContext: context,
  } as unknown as ProcessInputStepArgs);
  return Object.keys((result as { tools?: Record<string, unknown> }).tools ?? {});
}

describe("AI Decide upgrade tool", () => {
  it("is offered only to AI Decide-routed runs on a chat thread", async () => {
    const routed = new RequestContext();
    routed.set(MASTRA_THREAD_ID_KEY, "thread-1");
    routed.set(MASTRA_MODEL_ROUTE_KEY, { model: "gpt", selection: "ai-decide" });
    assert.deepEqual(await toolsFor(routed), ["existing", AI_DECIDE_UPGRADE_TOOL]);

    const requested = new RequestContext();
    requested.set(MASTRA_THREAD_ID_KEY, "thread-2");
    requested.set(MASTRA_MODEL_OVERRIDE_KEY, "ai-decide-fast");
    assert.deepEqual(await toolsFor(requested), ["existing", AI_DECIDE_UPGRADE_TOOL]);

    const explicit = new RequestContext();
    explicit.set(MASTRA_THREAD_ID_KEY, "thread-3");
    explicit.set(MASTRA_MODEL_ROUTE_KEY, { model: "gpt", selection: "explicit" });
    assert.deepEqual(await toolsFor(explicit), ["existing"]);

    const threadless = new RequestContext();
    threadless.set(MASTRA_MODEL_ROUTE_KEY, { model: "gpt", selection: "ai-decide" });
    assert.deepEqual(await toolsFor(threadless), ["existing"]);
  });
});
