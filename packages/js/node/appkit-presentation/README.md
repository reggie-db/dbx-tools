# @dbx-tools/appkit-presentation

AppKit composition for the presentation store. `createPresentationOperations(store, resolveCaller)` defines create, inspect, mutation preview/apply/undo, and validate operations from the shared Zod contracts. `presentationToolRegistry` adapts the same catalog to AppKit's native tools. The host resolver must provide an authorized scope and author from current execution context; it must fail closed when that context is absent. Tool inputs cannot select a scope or filesystem root. Create, apply, and undo carry write and approval metadata.

```ts
import {
  createPresentationOperations,
  presentationToolRegistry,
} from "@dbx-tools/appkit-presentation";

const operations = createPresentationOperations(store, resolveCaller);
const tools = presentationToolRegistry(operations);
```

The package composes the public `@dbx-tools/presentation`, `@dbx-tools/shared-presentation`, and AppKit operation APIs. It does not import the browser editor or the server engine into browser code.

`presentationWorkflowFilesystem(runtime)` wraps the already authorized host filesystem with `@dbx-tools/appkit-mastra`'s existing adapter. It does not create another root, discover local decks, or copy content into a presentation-specific workspace implementation.

## Operation examples

The same registry is used by direct AppKit calls and native Mastra tools:

```ts
const operations = createPresentationOperations(store, resolveCaller, services);

const generation = await operations.presentation_generate.execute({
  operationId: crypto.randomUUID(),
  requestId: crypto.randomUUID(),
  brief: "Explain the target architecture and rollout plan.",
  brand,
});

const current = await operations.presentation_inspect.execute({ id: "architecture" });

const preview = await operations.presentation_preview.execute({
  presentation: current!.presentation,
  requestId: crypto.randomUUID(),
  mutations: [
    {
      op: "block.set",
      slideId: "architecture",
      blockId: "title",
      path: "/text",
      value: "Target architecture",
    },
  ],
});

const brandPreview = await operations.presentation_brand_preview.execute({ brand: nextBrand });
const applied = await operations.presentation_brand_apply.execute({
  presentation: current!.presentation,
  requestId: crypto.randomUUID(),
  brand: nextBrand,
});

await operations.presentation_generation_cancel.execute({
  id: generation.operation.id,
});
```

Generation, status, and cancellation remain native Mastra workflow operations. The operation store persists their run association before start and reconciles native status on retry; it does not poll through a presentation-owned scheduler.

## MCP App registration

Register presentation workflows and the MCP server before the Mastra instance is built:

```ts
const mastraHost = mastraPlugin.exports();

registerPresentationGenerationWorkflow(mastraHost, generationOperations);
registerPresentationMCPServer(mastraHost, {
  version: PACKAGE_VERSION,
  html: PRESENTATION_GUEST_HTML,
  store,
  services,
});
```

The server uses native `MCPServer.appResources` and advertises the editor as `ui://presentation/editor`. `appsRequireClientSupport` is enabled, so clients without the MCP Apps extension see ordinary structured tools without the app resource or UI link. Non-UI clients keep create, inspect, preview, apply, generation, status, cancellation, and artifact operations.

Presentation mutations remain approval-gated AppKit tools. Registering the presentation server does not enable global Mastra writes, approval-gated tools from other plugins, sharing, presence, accounts, or native administration routes. Scoped API access permits only the exact registered `/mcp/presentation/mcp` transport; unrelated MCP server ids and REST administration remain denied.

The browser host uses the official `AppBridge` and `PostMessageTransport`. It supplies no link, download, message, credential, or parent-page capability. Tool and resource calls are allowlisted, display modes are limited to inline/fullscreen, sizes are clamped, CSP/permissions are explicit, and teardown invalidates stale frames.

Completed tool output stores only the authorized presentation reference and requested display mode. Reopening a live or historical result extracts that reference, reauthorizes through the host client, and loads the current accepted revision. It does not trust a transcript snapshot, permanent URL, or self-HTTP call.

This package does not yet register an AppKit plugin, native Mastra workflow, or MCP App resource. `PresentationPluginOptions` is an in-process host contract, not a ready-to-mount plugin. Keep the capability disabled until those registrations and the storage, security, editor, and export acceptance tests are complete.
