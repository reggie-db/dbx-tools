/** Native revision-pinned presentation export workflow. */
import { createHash } from "node:crypto";
import { PresentationOperationStore } from "@dbx-tools/presentation";
import { toStableKey } from "@dbx-tools/shared-core";
import {
  PresentationExportRequestSchema,
  PresentationExportResultSchema,
  type PresentationArtifactManifest,
  type PresentationExportRequest,
  type PresentationRevision,
} from "@dbx-tools/shared-presentation";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";

export const PRESENTATION_EXPORT_WORKFLOW_KEY = "presentationExport";

const PinnedExportSchema = z.strictObject({
  request: PresentationExportRequestSchema,
  revision: z.custom<PresentationRevision>(),
});

export interface PresentationExportWorkflowOperations {
  load(scope: string, request: PresentationExportRequest): Promise<PresentationRevision>;
  render(
    scope: string,
    request: PresentationExportRequest,
    revision: PresentationRevision,
    signal?: AbortSignal,
  ): Promise<PresentationArtifactManifest>;
}

export function createPresentationExportWorkflow(operations: PresentationExportWorkflowOperations) {
  const pin = createStep({
    id: "pin-export-revision",
    inputSchema: PinnedExportSchema,
    outputSchema: PinnedExportSchema,
    execute: async ({ inputData }) => {
      const { request, revision } = inputData;
      if (
        revision.presentation.id !== request.presentation.id ||
        revision.presentation.revision !== request.presentation.revision
      ) {
        throw new Error("Presentation export source revision changed during pinning.");
      }
      return inputData;
    },
  });
  const render = createStep({
    id: "render-export",
    inputSchema: PinnedExportSchema,
    outputSchema: PresentationExportResultSchema,
    execute: async ({ inputData, resourceId, requestContext, abortSignal, writer }) => {
      const scope = resourceId ?? requestContext.get(MASTRA_RESOURCE_ID_KEY);
      if (typeof scope !== "string" || !scope) {
        throw new Error("Presentation export requires a user resource identifier.");
      }
      await writer?.write({ type: "presentation-export-progress", stage: "render" });
      return PresentationExportResultSchema.parse({
        artifact: await operations.render(
          scope,
          inputData.request,
          inputData.revision,
          abortSignal,
        ),
      });
    },
  });
  return createWorkflow({
    id: "presentation-export",
    inputSchema: PinnedExportSchema,
    outputSchema: PresentationExportResultSchema,
    options: { autoRestartActiveRuns: false },
  })
    .then(pin)
    .then(render)
    .commit();
}

export type PresentationExportWorkflow = ReturnType<typeof createPresentationExportWorkflow>;

export function presentationExportRequestDigest(request: PresentationExportRequest): string {
  return createHash("sha256").update(toStableKey(request)).digest("hex");
}

export async function startPresentationExport(
  workflow: PresentationExportWorkflow,
  operationStore: PresentationOperationStore,
  operations: PresentationExportWorkflowOperations,
  scope: string,
  request: PresentationExportRequest,
) {
  const operation = await operationStore.ensureWorkflow(
    scope,
    request.operationId,
    presentationExportRequestDigest(request),
    () => request.operationId,
  );
  if (operation.state !== "pending") return operation;
  const workflowId = operation.workflowId!;
  const revision = await operations.load(scope, request);
  if (
    revision.presentation.id !== request.presentation.id ||
    revision.presentation.revision !== request.presentation.revision
  ) {
    throw new Error("Presentation export source revision is not accepted.");
  }
  return operationStore.reconcile(scope, request.operationId, {
    inspect: async () => {
      const snapshot = await workflow.getWorkflowRunById(workflowId);
      if (!snapshot) return "not-started";
      if (snapshot.status === "success") return "succeeded";
      if (snapshot.status === "failed" || snapshot.status === "tripwire") return "failed";
      if (snapshot.status === "canceled") return "cancelled";
      return "running";
    },
    start: async () => {
      const run = await workflow.createRun({ runId: workflowId, resourceId: scope });
      await run.startAsync({
        inputData: { request, revision },
        requestContext: new RequestContext([[MASTRA_RESOURCE_ID_KEY, scope]]),
      });
    },
  });
}
