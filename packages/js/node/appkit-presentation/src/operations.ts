/** One host-authorized operation catalog for direct calls and AppKit/Mastra tools. */
import { defineOperations, toolRegistryFromOperations } from "@dbx-tools/appkit";
import type { PresentationStore } from "@dbx-tools/presentation";
import {
  DEFAULT_PRESENTATION_LAYOUT_PACK,
  PresentationArtifactResolveResultSchema,
  PresentationArtifactResolveSchema,
  PresentationBrandApplyResultSchema,
  PresentationBrandApplySchema,
  PresentationBrandPreviewResultSchema,
  PresentationBrandPreviewSchema,
  PresentationComponentDiscoveryResultSchema,
  PresentationComponentDiscoverySchema,
  PresentationCreateSchema,
  PresentationGenerationCancelSchema,
  PresentationGenerationRequestSchema,
  PresentationGenerationStartResultSchema,
  PresentationGenerationStatusSchema,
  PresentationExportCancelSchema,
  PresentationExportRequestSchema,
  PresentationExportStartResultSchema,
  PresentationExportStatusSchema,
  PresentationInspectSchema,
  PresentationMutationSchema,
  PresentationMutationResultSchema,
  PresentationRevisionSchema,
  PresentationMutationPreviewSchema,
  PresentationValidationSchema,
  PresentationUndoSchema,
  PresentationOpenResultSchema,
  PresentationOpenSchema,
  type PresentationArtifactManifest,
  type PresentationBrandApply,
  type PresentationMutationResult,
  type PresentationGenerationRequest,
  type PresentationExportRequest,
  type PresentationOperationStatus,
  type ResolvedPresentationBrand,
  type PresentationScope,
} from "@dbx-tools/shared-presentation";

/** Caller identity is supplied by the host execution context, never operation input. */
export interface PresentationCaller {
  readonly scope: PresentationScope;
  readonly author: { readonly kind: "human" | "agent"; readonly name: string };
  readonly progress?: (event: {
    readonly stage: string;
    readonly message?: string;
  }) => void | Promise<void>;
}

/** A request-scoped identity provider; it must fail closed when context is unavailable. */
export type PresentationCallerResolver = () => PresentationCaller;

/** Host-owned behavior not implemented by the revision store itself. */
export interface PresentationOperationServices {
  previewBrand(
    input: { brand: unknown },
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<ResolvedPresentationBrand> | ResolvedPresentationBrand;
  applyBrand(
    input: PresentationBrandApply,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationMutationResult> | PresentationMutationResult;
  resolveArtifact(
    id: string,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationArtifactManifest | undefined> | PresentationArtifactManifest | undefined;
  startGeneration(
    input: PresentationGenerationRequest,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationOperationStatus> | PresentationOperationStatus;
  generationStatus(
    operationId: string,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationOperationStatus | undefined> | PresentationOperationStatus | undefined;
  cancelGeneration(
    operationId: string,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationOperationStatus> | PresentationOperationStatus;
  startExport(
    input: PresentationExportRequest,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationOperationStatus> | PresentationOperationStatus;
  exportStatus(
    operationId: string,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationOperationStatus | undefined> | PresentationOperationStatus | undefined;
  cancelExport(
    operationId: string,
    caller: PresentationCaller,
    signal?: AbortSignal,
  ): Promise<PresentationOperationStatus> | PresentationOperationStatus;
}

/** Use the same Zod inputs and store methods for agent tools and host UI requests. */
export function createPresentationOperations(
  store: PresentationStore,
  caller: PresentationCallerResolver,
  services?: PresentationOperationServices,
) {
  const resolve = (): PresentationCaller => {
    const current = caller();
    if (!current?.scope || !current.author?.name) {
      throw new Error("Presentation caller context is required.");
    }
    return current;
  };
  const requireServices = (): PresentationOperationServices => {
    if (!services) throw new Error("Presentation operation services are not configured.");
    return services;
  };
  const checkSignal = (signal?: AbortSignal): void => signal?.throwIfAborted();
  return defineOperations({
    presentation_create: {
      schema: PresentationCreateSchema.meta({
        appkitTool: { agentTool: true, effect: "write", approval: true, requiresUserContext: true },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        const { scope } = resolve();
        const result = PresentationMutationResultSchema.parse(
          await store.create(scope, input.requestId, input.document),
        );
        checkSignal(signal);
        return result;
      },
    },
    presentation_inspect: {
      schema: PresentationInspectSchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: async ({ id }, signal) => {
        checkSignal(signal);
        const { scope } = resolve();
        const revision = await store.inspect(scope, id);
        checkSignal(signal);
        return revision ? PresentationRevisionSchema.parse(revision) : undefined;
      },
    },
    presentation_components: {
      schema: PresentationComponentDiscoverySchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: ({ kind }, signal) => {
        checkSignal(signal);
        return PresentationComponentDiscoveryResultSchema.parse({
          ...DEFAULT_PRESENTATION_LAYOUT_PACK,
          components: kind
            ? DEFAULT_PRESENTATION_LAYOUT_PACK.components.filter(
                (component) => component.kind === kind,
              )
            : DEFAULT_PRESENTATION_LAYOUT_PACK.components,
        });
      },
    },
    presentation_preview: {
      schema: PresentationMutationSchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        const { scope, author } = resolve();
        const result = PresentationMutationPreviewSchema.parse(
          await store.preview(scope, input, author),
        );
        checkSignal(signal);
        return result;
      },
    },
    presentation_apply: {
      schema: PresentationMutationSchema.meta({
        appkitTool: { agentTool: true, effect: "write", approval: true, requiresUserContext: true },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        const { scope, author } = resolve();
        const result = PresentationMutationResultSchema.parse(
          await store.apply(scope, input, author),
        );
        checkSignal(signal);
        return result;
      },
    },
    presentation_undo: {
      schema: PresentationUndoSchema.meta({
        appkitTool: { agentTool: true, effect: "write", approval: true, requiresUserContext: true },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        const { scope, author } = resolve();
        const result = PresentationMutationResultSchema.parse(
          await store.undo(scope, input, author),
        );
        checkSignal(signal);
        return result;
      },
    },
    presentation_validate: {
      schema: PresentationInspectSchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: async ({ id }, signal) => {
        checkSignal(signal);
        const { scope } = resolve();
        const result = PresentationValidationSchema.parse(await store.validate(scope, id));
        checkSignal(signal);
        return result;
      },
    },
    presentation_brand_preview: {
      schema: PresentationBrandPreviewSchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        return PresentationBrandPreviewResultSchema.parse(
          await requireServices().previewBrand(input, resolve(), signal),
        );
      },
    },
    presentation_brand_apply: {
      schema: PresentationBrandApplySchema.meta({
        appkitTool: { agentTool: true, effect: "write", approval: true, requiresUserContext: true },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        return PresentationBrandApplyResultSchema.parse(
          await requireServices().applyBrand(input, resolve(), signal),
        );
      },
    },
    presentation_open: {
      schema: PresentationOpenSchema.meta({
        appkitTool: {
          agentTool: true,
          effect: "read",
          requiresUserContext: true,
          uiResourceUri: "ui://presentation/editor",
        },
      }),
      execute: async ({ id, mode }, signal) => {
        checkSignal(signal);
        const { scope } = resolve();
        const revision = await store.inspect(scope, id);
        if (!revision) throw new Error("Presentation not found in the authorized scope.");
        return PresentationOpenResultSchema.parse({ mode, revision });
      },
    },
    presentation_artifact: {
      schema: PresentationArtifactResolveSchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: async ({ id }, signal) => {
        checkSignal(signal);
        const artifact = await requireServices().resolveArtifact(id, resolve(), signal);
        return artifact ? PresentationArtifactResolveResultSchema.parse(artifact) : undefined;
      },
    },
    presentation_generate: {
      schema: PresentationGenerationRequestSchema.meta({
        appkitTool: {
          agentTool: true,
          effect: "write",
          approval: true,
          requiresUserContext: true,
          idempotent: true,
        },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        return PresentationGenerationStartResultSchema.parse(
          await requireServices().startGeneration(input, resolve(), signal),
        );
      },
    },
    presentation_generation_status: {
      schema: PresentationGenerationStatusSchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: async ({ id }, signal) => {
        checkSignal(signal);
        const status = await requireServices().generationStatus(id, resolve(), signal);
        return status ? PresentationGenerationStartResultSchema.parse(status) : undefined;
      },
    },
    presentation_generation_cancel: {
      schema: PresentationGenerationCancelSchema.meta({
        appkitTool: { agentTool: true, effect: "write", requiresUserContext: true },
      }),
      execute: async ({ id }, signal) => {
        checkSignal(signal);
        return PresentationGenerationStartResultSchema.parse(
          await requireServices().cancelGeneration(id, resolve(), signal),
        );
      },
    },
    presentation_export: {
      schema: PresentationExportRequestSchema.meta({
        appkitTool: {
          agentTool: true,
          effect: "write",
          approval: true,
          requiresUserContext: true,
          idempotent: true,
        },
      }),
      execute: async (input, signal) => {
        checkSignal(signal);
        return PresentationExportStartResultSchema.parse(
          await requireServices().startExport(input, resolve(), signal),
        );
      },
    },
    presentation_export_status: {
      schema: PresentationExportStatusSchema.meta({
        appkitTool: { agentTool: true, effect: "read", requiresUserContext: true },
      }),
      execute: async ({ id }, signal) => {
        checkSignal(signal);
        const status = await requireServices().exportStatus(id, resolve(), signal);
        return status ? PresentationExportStartResultSchema.parse(status) : undefined;
      },
    },
    presentation_export_cancel: {
      schema: PresentationExportCancelSchema.meta({
        appkitTool: { agentTool: true, effect: "write", requiresUserContext: true },
      }),
      execute: async ({ id }, signal) => {
        checkSignal(signal);
        return PresentationExportStartResultSchema.parse(
          await requireServices().cancelExport(id, resolve(), signal),
        );
      },
    },
  });
}

/** Adapt the catalog with AppKit's own tool registry, without a second dispatcher. */
export function presentationToolRegistry(
  operations: ReturnType<typeof createPresentationOperations>,
) {
  return toolRegistryFromOperations(operations);
}
