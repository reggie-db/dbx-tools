# @dbx-tools/appkit-slides

Connect an AppKit application to a deck service. The plugin publishes
iframe configuration, forwards the native `deck.list` HTTP action, and
automatically supplies agent tools for the same user-owned decks. It can also
forward Streamable HTTP MCP traffic when an external service supports it.

## Start a same-application dbx-slides process

```ts
import { lakebase, server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";
import { slides } from "@dbx-tools/appkit-slides";

await appkit.createApp({
  plugins: [server(), lakebase(), slides()],
});
```

## Enable the deck-authoring skill

```ts
import { slidesSkillMounts } from "@dbx-tools/appkit-slides";
import { mastra } from "@dbx-tools/appkit-mastra";

mastra({ localSkillMounts: slidesSkillMounts() });
```

This opt-in publishes the actual `dbx-tools-slides` skill and its on-demand
references through Mastra's native skill tools. It adds no registry or action
adapter. Omitting the mount keeps the skill unavailable; existing first-name
precedence applies when a consumer supplies another skill with the same name.

With no configuration, the first request installs the latest published
prebuilt dbx-slides Bun archive using its release checksum and immutable source
revision. Its native preparation command installs only the frozen external
runtime dependencies, using the application's configured registry. Preparation
runs in disposable staging under the shared installation lock; a failure cannot
replace an accepted installation. No application build or Chromium download is
performed. The completed package is cached by release, platform, architecture,
and Bun version between runs. The plugin runs the server with its
bundled default deck on a random loopback port.

To run a local checkout without packaging it:

```ts
slides({ sidecar: { cwd: "/absolute/path/to/dbx-slides" } });
```

The first deck-list or MCP request runs `bun run server` in that directory.
The native source server builds its own browser assets on demand. Application
startup does not build or package the checkout, download a release, or install
dependencies. Install the checkout's dependencies through its native workflow
before use. Concurrent requests share one startup; failed startup can retry.
The plugin itself does not watch source files.
Use `sidecar.args` to select an explicit native `--deck` if needed.

For this repository's local demo, set `DBX_TOOLS_SLIDES_SOURCE_DIR` to the
checkout's absolute path in the ignored root `.env`, then run `bun run demo`.
The demo's shared development watcher automatically treats checkout changes,
including editor/CSS sources, as backend input. It stops the owned sidecar and
restarts the host, clearing cached MCP sessions and tool definitions; the next
slides request starts the current source. Generated and dependency files retain
the watcher's normal exclusions. A paused watcher holds these restarts until
the changes are applied. Omitting the checkout path retains the managed release
installer.

When Lakebase is configured,
the plugin creates a random broker token for this application process and
supplies it to the child through the dbx-slides credential environment variable,
not command-line arguments or browser configuration. No persistent token file
is needed in this mode.

Before authorizing that consumer, the plugin prepares the dedicated
`dbx_slides` PostgreSQL schema through AppKit's central
`prepareLakebaseSchema` helper. The schema uses the existing AppKit storage
schema's owner and explicit writer roles, so local owner and deployed service
principal access remain aligned. Read-only roles and `PUBLIC` are not promoted
to writers. Existing-object and future-object grants are normalized
transactionally; a failure prevents broker authorization and child launch.
Preparation runs on first use, not during application startup. To select another
dedicated schema, set `sidecar.postgresSchema`; the plugin passes it to
dbx-slides with its native `--postgres-schema` option. It never falls back to
`public` or creates a principal-specific storage schema.

The first deck-list or agent MCP request starts the child after AppKit's native
server is listening. `SlidesHost` loads that list before opening an iframe.
Concurrent requests share startup, and the MCP provider waits for the native
dbx-slides `/health` endpoint before returning its endpoint to Mastra. That check
initializes MCP and discovers its tools before reporting success. Startup probes
stop after success; application startup never waits for the child.

When Lakebase is configured, the child obtains
the complete PostgreSQL
connection from `POST /api/lakebase/connection` using the captured native
Lakebase provider and app service identity. Requests cannot select a different
database or identity. Stopping AppKit revokes broker access, cancels startup,
and terminates the child process tree through the shared process supervisor.
A failed startup returns a sanitized service-unavailable response and a later
request can retry.

Managed mode requires a native `server()` plugin. If a native `lakebase()`
plugin is configured, the child uses its app-owned PostgreSQL connection.
Without Lakebase, no broker endpoint or token is supplied and dbx-slides uses
its file storage. Extra arguments cannot override the managed port, connection
endpoint, or broker authentication.

Managed browser traffic is proxied through `/api/slides/host/` on the AppKit
origin, including editor assets and actions. The loopback address and broker
token are never published to the browser. Host OAuth and cookies are stripped
before forwarding; the plugin supplies the authenticated AppKit user identity.
Native dbx-slides owns user-isolated storage. File mode defaults to
`.dbx-tools/slides` under the app working directory; set `sidecar.fileStorageDir`
to use a persistent mounted directory. The bundled seed deck is not modified.

## Let agents use the same decks

Managed `slides()` automatically supplies its randomly allocated loopback
Streamable HTTP MCP endpoint to Mastra. Mastra's native `MCPClient` discovers
all tools and schemas published by the current dbx-slides server for each
request's trusted application identity. It connects at run time so durable
turns can reestablish the session after client context is gone. Mastra reuses
native clients per application user, and its serialized tool definitions are
cached in bounded process memory for five minutes and hydrated through its
native API without rediscovery on each turn. The native
server owns implemented-tool filtering, deck storage, revision checks, and
resources. No HTTP action-to-tool wrappers or tool catalog are maintained here.

On native servers whose discovered tools declare `targetDeck`, carry the id
returned by `deck_create` as `targetDeck` on every subsequent read, revisioned
write and final check. Creating a deck does not change the cached MCP session's
default, and browser selection does not retarget it. Confirm the returned deck
identity before writing. Native routing keeps concurrent calls independent and
uses the session's trusted user context; the plugin adds no targeting adapter.
Do not pass undeclared fields to servers that lack this capability.

Read-only MCP tools run directly; tools not marked read-only require Mastra
approval. Native tools marked as non-destructive `deck-edit` operations reuse
the first successful approval for the same explicit `targetDeck` within that
turn. A different deck or turn requires approval again. Destructive operations,
sharing, account changes, administration, templates, and implicit targets remain
individually gated. Older servers without this native metadata keep individual
approvals. The native server binds user identity to each MCP session,
and clients disconnect at application shutdown.

Set `agentTools: false`
to disable automatic discovery or `ambientTools: false` on a Mastra agent to
omit inherited MCP tools. Independently managed services remain opt-in with
`agentTools: true` and a compatible native MCP endpoint. `mcpUrl` can override
the target for an independently managed service; it is unnecessary in managed
mode. Set `mcpUrl: false` to disable both discovery and the MCP proxy.
AppKit's `/api/slides/mcp` route forwards raw protocol messages for
clients that need the same-origin endpoint.

## Connect an independently managed service

```ts
import { createApp, server } from "@databricks/appkit";
import { slides } from "@dbx-tools/appkit-slides";

await createApp({
  plugins: [
    server(),
    slides({
      serviceUrl: new URL("https://slides.example/?user=current-user"),
      mcpUrl: new URL("https://slides.example/mcp"),
    }),
  ],
});
```

`serviceUrl` is the browser-reachable URL for the viewer and editor. Query values
such as `user` are preserved. In external mode it is also the upstream for
`POST /api/actions/deck.list`. `defaultDeckId` selects a deck when the
host route has no selection. Managed mode forwards MCP automatically; external mode requires `mcpUrl`.

## Forward native HTTP and MCP requests

The local AppKit routes are `POST /api/slides/decks` and, when enabled,
`GET`, `POST`, and `DELETE /api/slides/mcp`. MCP bodies, headers, session
identifiers, query values, and streaming responses pass through the HTTP proxy.
Authentication and protocol semantics remain owned by the upstream service.
Slides storage and action semantics stay in dbx-slides. The plugin does not
rebuild the native MCP server or its action implementations.
