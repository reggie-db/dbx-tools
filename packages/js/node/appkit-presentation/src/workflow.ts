/** Native Mastra workflow for host-model presentation generation. */
import { createHash } from "node:crypto";
import {
  PresentationOperationStore,
  type PresentationNativeWorkflowState,
} from "@dbx-tools/presentation";
import { toStableKey } from "@dbx-tools/shared-core";
import {
  PresentationDocumentSchema,
  PresentationFindingSchema,
  PresentationGenerationRequestSchema,
  PresentationGenerationResultSchema,
  PresentationMutationResultSchema,
  type PresentationDocument,
  type PresentationFinding,
  type PresentationGenerationRequest,
  type PresentationMutationResult,
} from "@dbx-tools/shared-presentation";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";

export const PRESENTATION_GENERATION_WORKFLOW_KEY = "presentationGeneration";

const CandidateSchema = z
  .strictObject({
    request: PresentationGenerationRequestSchema,
    document: PresentationDocumentSchema,
  })
  .describe("Generated native presentation candidate.");

const ValidatedCandidateSchema = CandidateSchema.extend({
  findings: z.array(PresentationFindingSchema),
}).strict();

/** Host model and publication behavior shared by workflow steps and scripted tests. */
export interface PresentationGenerationWorkflowOperations {
  compose(
    request: PresentationGenerationRequest,
    signal?: AbortSignal,
  ): Promise<PresentationDocument>;
  validate(
    document: PresentationDocument,
    signal?: AbortSignal,
  ): Promise<PresentationFinding[]> | PresentationFinding[];
  publish(
    scope: string,
    request: PresentationGenerationRequest,
    document: PresentationDocument,
    signal?: AbortSignal,
  ): Promise<PresentationMutationResult>;
}

/** Build the native durable workflow without provider credentials or a parallel executor. */
export function createPresentationGenerationWorkflow(
  operations: PresentationGenerationWorkflowOperations,
) {
  const compose = createStep({
    id: "compose-presentation",
    inputSchema: PresentationGenerationRequestSchema,
    outputSchema: CandidateSchema,
    execute: async ({ inputData, abortSignal, writer }) => {
      await writer?.write({
        type: "presentation-progress",
        stage: "compose",
        status: "started",
      });
      return {
        request: inputData,
        document: PresentationDocumentSchema.parse(
          await operations.compose(inputData, abortSignal),
        ),
      };
    },
  });
  const validate = createStep({
    id: "validate-presentation",
    inputSchema: CandidateSchema,
    outputSchema: ValidatedCandidateSchema,
    execute: async ({ inputData, abortSignal, writer }) => {
      await writer?.write({
        type: "presentation-progress",
        stage: "validate",
        status: "started",
      });
      const findings = z
        .array(PresentationFindingSchema)
        .parse(await operations.validate(inputData.document, abortSignal));
      if (findings.some((finding) => finding.severity === "error")) {
        throw new Error("Generated presentation has blocking validation findings.");
      }
      return { ...inputData, findings };
    },
  });
  const publish = createStep({
    id: "publish-presentation",
    inputSchema: ValidatedCandidateSchema,
    outputSchema: PresentationGenerationResultSchema,
    execute: async ({ inputData, abortSignal, writer, resourceId, requestContext }) => {
      const scope = resourceId ?? requestContext.get(MASTRA_RESOURCE_ID_KEY);
      if (typeof scope !== "string" || !scope) {
        throw new Error("Presentation generation requires a user resource identifier.");
      }
      await writer?.write({
        type: "presentation-progress",
        stage: "publish",
        status: "started",
      });
      return PresentationGenerationResultSchema.parse({
        result: PresentationMutationResultSchema.parse(
          await operations.publish(scope, inputData.request, inputData.document, abortSignal),
        ),
        findings: inputData.findings,
      });
    },
  });
  return createWorkflow({
    id: "presentation-generation",
    inputSchema: PresentationGenerationRequestSchema,
    outputSchema: PresentationGenerationResultSchema,
    options: { autoRestartActiveRuns: false },
  })
    .then(compose)
    .then(validate)
    .then(publish)
    .commit();
}

export type PresentationGenerationWorkflow = ReturnType<
  typeof createPresentationGenerationWorkflow
>;

/** Register through the existing AppKit Mastra workflow owner before it builds. */
export function registerPresentationGenerationWorkflow(
  host: {
    registerWorkflow(key: string, workflow: PresentationGenerationWorkflow): void;
  },
  operations: PresentationGenerationWorkflowOperations,
): PresentationGenerationWorkflow {
  const workflow = createPresentationGenerationWorkflow(operations);
  host.registerWorkflow(PRESENTATION_GENERATION_WORKFLOW_KEY, workflow);
  return workflow;
}

export function presentationGenerationRequestDigest(
  request: PresentationGenerationRequest,
): string {
  return createHash("sha256").update(toStableKey(request)).digest("hex");
}

function nativeState(status: string | undefined): PresentationNativeWorkflowState {
  if (status === undefined) return "not-started";
  if (status === "success") return "succeeded";
  if (status === "failed" || status === "tripwire") return "failed";
  if (status === "canceled") return "cancelled";
  return "running";
}

/** Persist and reconcile one native run without a presentation-owned queue or scheduler. */
export async function startPresentationGeneration(
  workflow: PresentationGenerationWorkflow,
  operationStore: PresentationOperationStore,
  scope: string,
  request: PresentationGenerationRequest,
) {
  const operation = await operationStore.ensureWorkflow(
    scope,
    request.operationId,
    presentationGenerationRequestDigest(request),
    () => request.operationId,
  );
  if (operation.state !== "pending") return operation;
  const workflowId = operation.workflowId;
  if (!workflowId) throw new Error("Presentation operation has no native workflow identifier.");
  return operationStore.reconcile(scope, request.operationId, {
    inspect: async () => {
      const snapshot = await workflow.getWorkflowRunById(workflowId);
      return nativeState(snapshot?.status);
    },
    start: async () => {
      const run = await workflow.createRun({ runId: workflowId, resourceId: scope });
      await run.startAsync({
        inputData: request,
        requestContext: new RequestContext([[MASTRA_RESOURCE_ID_KEY, scope]]),
      });
    },
  });
}
