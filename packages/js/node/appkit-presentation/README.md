# @dbx-tools/appkit-presentation

Host saved presentations, native authoring tools, isolated viewing, and PDF
exports in an authenticated AppKit application.

## Mount saved presentations

`presentation()` is a native AppKit plugin. It serves the saved-deck catalog,
isolated HTML viewer, and PDF export; discovers the full native Turboslide MCP
toolset; and exposes it through `plugins.presentation.toolkit()`. It closes its
native MCP client during AppKit shutdown. No separate process manager or user
service is installed.

```ts
import { createApp, server } from "@databricks/appkit";
import { mastra } from "@dbx-tools/appkit-mastra";
import {
  presentation,
  presentationAgentInstructions,
  presentationSkillMounts,
} from "@dbx-tools/appkit-presentation";

await createApp({
  plugins: [
    server(),
    mastra({
      localSkillMounts: presentationSkillMounts(),
      agents: {
        support: {
          instructions: presentationAgentInstructions("company-brief"),
          async tools(plugins) {
            return (await plugins.presentation?.toolkit({ prefix: "" })) ?? {};
          },
        },
      },
    }),
    presentation({
      source: {
        deckDirectory: "/srv/presentations/company-brief",
        cwd: "/srv/app",
      },
      pagePath: "/presentations",
    }),
  ],
});
```

Mount `SavedPresentations` from `@dbx-tools/ui-presentation/saved` at the configured
page path. The browser reads the plugin's published client configuration and
shared route builders; it does not import server engines. Its picker, Open
action, and PDF export all address the selected saved id. Missing ids return
not-found instead of falling back to the default deck.

For agent authoring through the plugin toolkit, `deck_create` creates a separate
deck; `from: "blank"` starts from the native blank template. Call
`presentation_open` with the returned id in edit mode before continuing to edit
it. That selects the saved deck for the current caller and conversation without
changing another conversation or the application's configured default. Present
mode only opens a link, and a call without a conversation id never changes the
editing target.

Selected-deck calls use Mastra's native MCPClient with the selected deck in its
stdio arguments or external connection URL. The plugin reuses the native tool
definitions discovered at startup, opens only the requested tool's native
connection, and disconnects it after each call, including failures. Only
selected identifiers are retained in a bounded process-memory cache; there is
no shared mutable active deck or connection pool.

Prefer native layout-based slide creation and targeted block updates when they
fit the requested change. When the model already has a complete slide,
`deck_insert_slide` accepts it in one revision-safe call. `deck_update_slide`
accepts multiple mutations for one slide under one base revision, so related
edits remain one atomic native write rather than parallel writes against stale
state. The packaged native MCP preserves its draft-7 schema marker and uses
references for repeated input definitions; Mastra hydrates those large schemas
without changing their validation contract. Deferred discovery still loads the
selected contract unchanged, not as a reduced-validation summary.

The configured native collection is shared by authenticated callers of this
application. Use a collection appropriate for that access boundary; this mode
does not claim per-user document isolation. Tool execution requires host caller
context. Presentation tool calls run directly without an additional approval
gate. Registering a Mastra sibling also registers the full native MCP proxy under
`presentation`.

By default the plugin lazily installs or reuses the pinned dbx-slides archive
through `@dbx-tools/core` `bin.ensure()` and connects to its `mcp` command with
Mastra's native stdio support. Package import and routine builds do not acquire
the engine. A host-managed `source.executable` keeps the same stdio path for a
development checkout without adding another installer or process manager.

To connect an already managed native MCP endpoint instead, pass the SDK's
Streamable HTTP connection configuration directly as `mcp: { url: new URL("https://slides.example/mcp?deck=company-brief") }`.
Its native request headers, authentication, protocol selection, and cancellation
remain owned by Mastra. The explicit HTTP connection bypasses local executable
acquisition for MCP discovery, while saved-file catalog and export operations
still use `source.executable` or the pinned lazy release.

Progress tracking is enabled in the native MCP client, and HTTP-connected tools
are marked for direct streaming execution rather than Code Mode. Native progress
notifications retain their per-call token and structured payload when forwarded
to the host's existing progress sink. The currently pinned Turboslide MCP emits
resource-change notifications but does not emit intermediate tool-progress
notifications; Streamable HTTP does not itself imply incremental tool output.

A host may supply `source.executable` for native CLI file operations and
`source.chromeExecutable` for its configured PDF browser. `seedDirectory`
optionally copies an authored deck only when the default deck is absent;
existing decks are never overwritten. The host owns the collection and browser
installation. No tunnel, database connection, scheduler, or user service is
created by this plugin.

## Authoring and design skills

`presentationSkillMounts()` locates the packaged `presentation-authoring` and
`presentation-design` skills in both source and installed layouts. Pass its
result to Mastra's `localSkillMounts`. The skills cover native revision-safe
edits, saved brand reuse, editable composition, typography, diagrams, rendering,
and export review without copying a version-specific action catalog.

## Durable revision operations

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

Durable revision operations remain an explicit host integration separate from
the native saved-deck collection. Supply the consumer's existing Postgres pool,
authorized filesystem, runtime limits, and workflow storage; the package does
not create a second pool. Register only the durable workflow and MCP write
capabilities the host supports.
