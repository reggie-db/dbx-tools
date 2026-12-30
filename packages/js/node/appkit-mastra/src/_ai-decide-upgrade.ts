/**
 * Offer the shared `request_model_upgrade` tool to agents routed by AI Decide.
 *
 * The tool contract (name, description, input) comes from
 * `@dbx-tools/shared-model-gateway`, so a Paseo plugin or another harness can
 * offer the same tool against the gateway's upgrade route.
 *
 * @module
 */

import {
  AI_DECIDE_UPGRADE_TOOL,
  AI_DECIDE_UPGRADE_TOOL_DESCRIPTION,
  AiDecideUpgradeInputSchema,
  aiDecideTierFromModelId,
} from "@dbx-tools/shared-model-gateway";
import type { InputProcessor, ProcessInputStepResult } from "@mastra/core/processors";
import type { RequestContext } from "@mastra/core/request-context";
import { MASTRA_THREAD_ID_KEY } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";

import type { MastraPluginConfig } from "./config.ts";
import { requestAiDecideUpgrade } from "./model.ts";
import {
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  type MastraModelRoute,
} from "./serving.ts";

/** Input processor that adds the upgrade tool while AI Decide routes the run. */
export function aiDecideUpgradeProcessor(config: MastraPluginConfig): InputProcessor {
  const tool = createTool({
    id: AI_DECIDE_UPGRADE_TOOL,
    description: AI_DECIDE_UPGRADE_TOOL_DESCRIPTION,
    inputSchema: AiDecideUpgradeInputSchema,
    execute: async (input, context) => {
      const requestContext = (context as { readonly requestContext?: RequestContext } | undefined)
        ?.requestContext;
      if (!requestContext) throw new Error("A model upgrade requires the run's request context.");
      const upgrade = await requestAiDecideUpgrade(requestContext, config, input);
      return {
        status: upgrade.status,
        message:
          "Model upgrade reserved for the next step. Continue without restarting or repeating completed work.",
      };
    },
  });
  return {
    id: "databricks-ai-decide-upgrade",
    description: "Lets an AI Decide-routed run ask for a stronger model.",
    processInputStep({ tools, requestContext }) {
      if (!routedByAiDecide(requestContext)) return { tools } as ProcessInputStepResult;
      return { tools: { ...tools, [AI_DECIDE_UPGRADE_TOOL]: tool } } as ProcessInputStepResult;
    },
  };
}

function routedByAiDecide(context: RequestContext | undefined): boolean {
  if (!context || typeof context.get(MASTRA_THREAD_ID_KEY) !== "string") return false;
  const route = context.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute | undefined;
  return (
    route?.selection === "ai-decide" ||
    aiDecideTierFromModelId(context.get(MASTRA_MODEL_OVERRIDE_KEY) as string | undefined) !==
      undefined
  );
}
