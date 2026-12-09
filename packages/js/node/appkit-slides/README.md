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

With no configuration, the first request installs the latest published
prebuilt dbx-slides Bun archive using its release checksum and immutable source
revision. Its native preparation command installs only the frozen external
runtime dependencies, using the application's configured registry. Preparation
runs in disposable staging under the shared installation lock; a failure cannot
replace an accepted installation. No application build or Chromium download is
performed. The completed package is cached by release, platform, architecture,
and Bun version between runs. The plugin runs the server with its
bundled default deck on a random loopback port.

To use a local checkout instead,
set `sidecar: { cwd: "/path/to/dbx-slides", args: ["--deck", "/path/to/deck"] }`.
When Lakebase is configured,
the plugin creates a random broker token for this application process and
supplies it to the child through the dbx-slides credential environment variable,
not command-line arguments or browser configuration. No persistent token file
is needed in this mode.

The first deck-list request starts the child after AppKit's native server is
listening. `SlidesHost` loads that list before opening an iframe.
Concurrent requests share startup. When Lakebase is configured, the child obtains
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

`agentTools: "auto"` is the default: managed mode offers `list_decks`,
`read_deck`, `action_contract`, `read_action`, and `write_action` through the native AppKit
ToolProvider contract. Mastra automatically inherits tools whose native toolkit
entries opt into inheritance. No MCP URL or separate CLI process is required.
Set `agentTools: false` to disable the provider, or `ambientTools: false` on a
Mastra agent to exclude inherited tools from that agent. Explicit agent tools
and plugin-level tool overrides take precedence over inherited tools.

The tools call dbx-slides' native HTTP actions, using the same trusted request
identity, storage, lazy startup, and teardown as the iframe. The agent reads content and revisions from the native editor document endpoint,
then reads an action's native contract; dbx-slides still owns input validation,
revision checks, and mutation behavior. The read tool rejects mutating actions.
The write tool requires approval, including for edits that remove slides or
replace text. The model selects a deck id, not a deck directory. User identity comes from
trusted application middleware, not tool arguments.

Independently managed services do not enable agent tools automatically. Set
`agentTools: true` only when that service provides the same native HTTP action
API and trusts the application-supplied identity header. `mcpUrl` controls only
raw protocol forwarding; it does not control these agent tools. The standalone
native server does not expose an MCP listener, so managed mode does not invent
one. Mastra's own MCP export retains its normal read-only/approval policy.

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
host route has no selection. Raw MCP forwarding is disabled unless `mcpUrl` is explicitly configured.

## Forward native HTTP and MCP requests

The local AppKit routes are `POST /api/slides/decks` and, when enabled,
`GET`, `POST`, and `DELETE /api/slides/mcp`. MCP bodies, headers, session
identifiers, query values, and streaming responses pass through the HTTP proxy.
Authentication and protocol semantics remain owned by the upstream service.
Slides storage and action semantics stay in dbx-slides. The plugin does not
rebuild the native MCP server or its action implementations.
