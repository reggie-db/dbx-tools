/** Native MCP Apps server for the authorized presentation surface. */
import type { PresentationStore } from "@dbx-tools/presentation";
import {
  PresentationExportRequestSchema,
  PresentationExportStartResultSchema,
  PresentationGenerationRequestSchema,
  PresentationGenerationStartResultSchema,
  PresentationMutationResultSchema,
  PresentationMutationSchema,
  PresentationOpenResultSchema,
  PresentationOpenSchema,
  PresentationOpenLinkSchema,
  type PresentationOpen,
  type PresentationOpenLink,
} from "@dbx-tools/shared-presentation";
import type { MCPServerBase } from "@mastra/core/mcp";
import { MASTRA_RESOURCE_ID_KEY } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";
import { MCPServer } from "@mastra/mcp";
import { createPresentationOperations, type PresentationOperationServices } from "./operations.ts";

export const PRESENTATION_MCP_SERVER_KEY = "presentation";
export const PRESENTATION_APP_RESOURCE_URI = "ui://presentation/editor";

export interface PresentationMCPServerOptions {
  readonly version: string;
  readonly html: string;
  readonly store: PresentationStore;
  readonly services: PresentationOperationServices;
  /** Host preparation before opening a referenced presentation, such as seeding a demo fixture. */
  readonly prepareOpen?: (scope: string, id: string, signal?: AbortSignal) => Promise<void>;
  /** Host-owned in-app link for the authorized presentation reference. */
  readonly openHref?: (input: {
    id: string;
    mode: "edit" | "present";
  }) => string | undefined;
  /** Resolve a caller-authorized presentation owned by a separate native host. */
  readonly resolveOpenLink?: (
    input: PresentationOpen,
    scope: string,
    signal?: AbortSignal,
  ) => Promise<PresentationOpenLink>;
  /** Presentation-only write tools exposed by explicit host choice. Defaults to none. */
  readonly writeTools?: readonly ("apply" | "generate" | "export")[];
}

/** Build one server whose tool and app resource use the official native APIs. */
export function createPresentationMCPServer(options: PresentationMCPServerOptions): MCPServer {
  const scopeFor = (context: { requestContext?: { get(key: string): unknown } }): string => {
    const scope = context.requestContext?.get(MASTRA_RESOURCE_ID_KEY);
    if (typeof scope !== "string" || !scope) {
      throw new Error("Presentation MCP tool requires authorized caller context.");
    }
    return scope;
  };
  const operationsFor = (context: { requestContext?: { get(key: string): unknown } }) => {
    const scope = scopeFor(context);
    return createPresentationOperations(
      options.store,
      () => ({
        scope,
        author: { kind: "human", name: "MCP client" },
      }),
      options.services,
    );
  };
  const open = createTool({
    id: "presentation_open",
    description: PresentationOpenSchema.description!,
    inputSchema: PresentationOpenSchema,
    mcp: {
      annotations: { readOnlyHint: true },
      _meta: { ui: { resourceUri: PRESENTATION_APP_RESOURCE_URI } },
    },
    execute: async (input, context) => {
      if (options.resolveOpenLink) {
        const result = PresentationOpenLinkSchema.parse(
          await options.resolveOpenLink(input, scopeFor(context ?? {}), context?.abortSignal),
        );
        if (result.presentation.id !== input.id) {
          throw new Error("Presentation host returned a different saved presentation.");
        }
        return {
          content: [{
            type: "text" as const,
            text: `Opened ${result.title}. [Open presentation](${result.href})`,
          }],
          structuredContent: result,
        };
      }
      await options.prepareOpen?.(
        scopeFor(context ?? {}),
        input.id,
        context?.abortSignal,
      );
      const operations = operationsFor(context ?? {});
      const result = PresentationOpenResultSchema.parse(
        await operations.presentation_open.execute(input, context?.abortSignal),
      );
      const href = options.openHref?.({ id: input.id, mode: input.mode });
      return {
        content: [
          {
            type: "text" as const,
            text: href
              ? `Opened ${result.revision.document.deck.title}. [Open presentation](${href})`
              : `Opened ${result.revision.presentation.id}.`,
          },
        ],
        structuredContent: result,
      };
    },
  });
  const writeTools = new Set(options.writeTools ?? []);
  const tools = {
    presentation_open: open,
    ...(writeTools.has("apply")
      ? {
          presentation_apply: createTool({
            id: "presentation_apply",
            description: PresentationMutationSchema.description!,
            inputSchema: PresentationMutationSchema,
            mcp: {
              annotations: { destructiveHint: true, idempotentHint: true },
            },
            execute: async (input, context) => {
              const result = PresentationMutationResultSchema.parse(
                await operationsFor(context ?? {}).presentation_apply.execute(
                  input,
                  context?.abortSignal,
                ),
              );
              return {
                content: [{ type: "text" as const, text: `Edit ${result.status}.` }],
                structuredContent: result,
              };
            },
          }),
        }
      : {}),
    ...(writeTools.has("generate")
      ? {
          presentation_generate: createTool({
            id: "presentation_generate",
            description: PresentationGenerationRequestSchema.description!,
            inputSchema: PresentationGenerationRequestSchema,
            mcp: {
              annotations: { destructiveHint: true, idempotentHint: true },
            },
            execute: async (input, context) => {
              const result = PresentationGenerationStartResultSchema.parse(
                await operationsFor(context ?? {}).presentation_generate.execute(
                  input,
                  context?.abortSignal,
                ),
              );
              return {
                content: [{ type: "text" as const, text: `Generation ${result.state}.` }],
                structuredContent: result,
              };
            },
          }),
        }
      : {}),
    ...(writeTools.has("export")
      ? {
          presentation_export: createTool({
            id: "presentation_export",
            description: PresentationExportRequestSchema.description!,
            inputSchema: PresentationExportRequestSchema,
            mcp: {
              annotations: { destructiveHint: false, idempotentHint: true },
            },
            execute: async (input, context) => {
              const result = PresentationExportStartResultSchema.parse(
                await operationsFor(context ?? {}).presentation_export.execute(
                  input,
                  context?.abortSignal,
                ),
              );
              return {
                content: [{ type: "text" as const, text: `Export ${result.state}.` }],
                structuredContent: result,
              };
            },
          }),
        }
      : {}),
  };
  return new MCPServer({
    id: PRESENTATION_MCP_SERVER_KEY,
    name: "Presentation",
    version: options.version,
    tools,
    appResources: {
      [PRESENTATION_APP_RESOURCE_URI]: {
        name: "Presentation editor",
        description: "Authorized editable presentation surface.",
        html: options.html,
      },
    },
    appsRequireClientSupport: true,
    legacy: "stateless",
  });
}

/** Register through the existing Mastra composition owner before startup. */
export function registerPresentationMCPServer(
  host: { registerMCPServer(key: string, server: MCPServerBase): void },
  options: PresentationMCPServerOptions,
): MCPServer {
  const server = createPresentationMCPServer(options);
  host.registerMCPServer(PRESENTATION_MCP_SERVER_KEY, server);
  return server;
}
