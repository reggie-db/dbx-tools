/**
 * Mastra-backed prompt-injected structured generation.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/appkit";
import { buildModel, RESPONSES_PROVIDER_OPTIONS } from "@dbx-tools/appkit-mastra";
import type { ModelGroup } from "@dbx-tools/dbx-model-catalog/browser";
import type { ModelOptimization } from "@dbx-tools/shared-model";
import { Agent } from "@mastra/core/agent";
import type { MessageListInput } from "@mastra/core/agent/message-list";
import type { z } from "zod";
import { BRAND_GENERATION_ATTEMPTS } from "./defaults.ts";

/** Options for one isolated structured synthesis pass. */
export interface StructuredGenerationOptions<TSchema extends z.ZodType> {
  /** Stable operation identifier. */
  id: string;
  /** Trusted system instructions. */
  instructions: string;
  /** Data-only prompt. */
  prompt: MessageListInput;
  /** Zod-owned output contract. */
  schema: TSchema;
  /** Optional model preference. */
  model?: string;
  /** Optional catalog-owned model group. */
  modelGroup?: ModelGroup;
  /** Optional ranking objective within the selected group. */
  optimizeFor?: ModelOptimization;
  /** Require the selected model to accept image inputs. */
  requiresImageInput?: boolean;
  /** Explicit workspace client for standalone callers. */
  workspaceClient?: WorkspaceClient;
  /** External cancellation. */
  signal?: AbortSignal;
}

/** Generate and validate one structured object without provider response-format APIs. */
export async function generateStructured<TSchema extends z.ZodType>(
  options: StructuredGenerationOptions<TSchema>,
): Promise<z.output<TSchema>> {
  const model = await buildModel({ modelOverride: false }, undefined, {
    ...(options.model ? { modelId: options.model } : {}),
    ...(options.modelGroup ? { modelGroup: options.modelGroup } : {}),
    ...(options.optimizeFor ? { optimizeFor: options.optimizeFor } : {}),
    ...(options.requiresImageInput ? { requiresImageInput: true } : {}),
    ...(options.workspaceClient ? { workspaceClient: options.workspaceClient } : {}),
  });
  const agent = new Agent({
    id: options.id,
    name: options.id,
    instructions: options.instructions,
    model,
    maxRetries: BRAND_GENERATION_ATTEMPTS - 1,
  });
  const result = await agent.generate(options.prompt, {
    structuredOutput: {
      schema: options.schema,
      jsonPromptInjection: "system",
    },
    providerOptions: RESPONSES_PROVIDER_OPTIONS,
    ...(options.signal ? { abortSignal: options.signal } : {}),
  });
  return options.schema.parse(result.object);
}
