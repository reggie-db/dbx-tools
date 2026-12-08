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
        deckDirectory: "/srv/presentation-templates/company-brief",
        cwd: "/srv/app",
      },
      storageRoot: "/srv/presentations",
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

Selected-deck calls use Mastra's native `MCPClient` against the native server's
per-deck Streamable HTTP endpoint. The plugin reuses the exact tool definitions
published by `GET api/mcp/tools`, opens only the requested tool connection, and
disconnects it after each call, including failures. Only selected deck ids are
retained in a bounded process-memory cache; there is no shared mutable active
deck or connection pool.

Prefer native layout-based slide creation and targeted block updates when they
fit the requested change. When the model already has a complete slide,
`deck_insert_slide` accepts it in one revision-safe call. `deck_update_slide`
accepts multiple mutations for one slide under one base revision, so related
edits remain one atomic native write rather than parallel writes against stale
state. The native MCP preserves its draft-7 schema marker and uses references
for repeated input definitions. The plugin hydrates those exact schemas through
Mastra instead of maintaining a reduced or duplicated action catalog.

## User storage and identity

The host supplies one central `storageRoot`; dbx-slides owns the layout beneath
it. In trusted proxy mode, dbx-slides hashes the canonical identity and stores
each caller's decks beneath a separate native home:

```text
<storageRoot>/users/<sha256>/decks/<deckId>
```

Set the root explicitly or with
`DBX_TOOLS_PRESENTATION_STORAGE_ROOT`. Relative roots resolve from
`source.cwd`. `seedDirectory`, or `source.deckDirectory` when no seed is
configured, is imported once into each new native user home. Existing user
content is not overwritten, and deleting the seed deck does not recreate it.
Catalog reads, MCP operations, and HTML/PDF exports all resolve through the
same native user scope.

The plugin derives identity from AppKit's authenticated request or tool context.
Its server-side catalog, export, and MCP clients send that resolved identity as
`X-Forwarded-User` to dbx-slides. It does not forward browser requests or rewrite
their headers. Request parameters and URLs cannot select another user or
filesystem root. Missing identity fails closed.

## Managed and external native servers

Managed mode starts one attached dbx-slides editor child for the plugin. The
child receives the central storage root, seed directory, and trusted identity
mode. AppKit waits for the versioned readiness record, validates
the health contract, and stops only that owned child during shutdown. Engine
acquisition remains lazy through `@dbx-tools/core` `bin.ensure()`; importing the
package and routine builds do not download or start dbx-slides. For a development
checkout, `source.editorExecutable` selects the editor entrypoint without adding
another installer or service manager.

```ts
presentation({
  source: {
    deckDirectory: "/srv/presentation-templates/company-brief",
    cwd: "/srv/app",
    editorExecutable: "/workspace/dbx-slides/bin/dbx-slides-editor",
  },
  storageRoot: "/srv/presentations",
});
```

External mode attaches to an already-running compatible loopback server. Set
`nativeServerUrl` or `DBX_TOOLS_PRESENTATION_NATIVE_SERVER_URL` to a trailing
slash HTTP loopback URL. The plugin validates native health but does not install,
spawn, monitor, terminate, or kill that server. It closes only its own MCP
sessions. The external server's own `--decks` and `--seed-deck` arguments
select its storage root and seed; plugin `storageRoot` is used only when the
plugin starts the managed child.

```ts
presentation({
  source: {
    deckDirectory: "/srv/presentation-templates/company-brief",
    cwd: "/srv/app",
  },
  nativeServerUrl: "http://127.0.0.1:51451/api/presentation/native/",
});
```

Both paths can be exercised locally without deployment:

```bash
# Attach to a separately started native server.
DBX_TOOLS_PRESENTATION_NATIVE_SERVER_URL=http://127.0.0.1:51451/api/presentation/native/ \
bun run demo

# Or let the plugin own the configured development editor child.
TURBOSLIDE_EDITOR_EXECUTABLE=/workspace/dbx-slides/bin/dbx-slides-editor \
DBX_TOOLS_PRESENTATION_STORAGE_ROOT=/tmp/dbx-slides-users \
bun run demo
```

The plugin does not mount a native editor reverse proxy. Its browser surface
uses only the saved-presentation catalog and HTML/PDF export endpoints; native
pages, assets, SSE, actions, and MCP endpoints are not exposed through AppKit.
The configured native server URL is used only by server-side clients and is not
published to browsers. Interactive native editing requires a separately
authenticated integration rather than a header-injecting browser proxy. The
native server remains loopback-only; do not expose its trusted-identity listener
directly to untrusted clients.

Progress tracking is enabled in each native MCP client, and native tools are
marked for direct streaming execution rather than Code Mode. Native progress
notifications retain their per-call token and structured payload when forwarded
to the host's existing progress sink. Tool execution does not add another
approval gate.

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
