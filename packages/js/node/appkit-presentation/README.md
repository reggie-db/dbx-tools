# @dbx-tools/appkit-presentation

Connect an AppKit application to an independently managed presentation service.
The plugin publishes iframe configuration, forwards the native `deck.list` HTTP
action, and can forward the complete Streamable HTTP MCP transport.

## Register the presentation service

```ts
import { createApp, server } from "@databricks/appkit";
import { presentation } from "@dbx-tools/appkit-presentation";

await createApp({
  plugins: [
    server(),
    presentation({
      serviceUrl: new URL("https://slides.example/?user=current-user"),
      mcpUrl: new URL("https://slides.example/mcp"),
    }),
  ],
});
```

The plugin does not start dbx-slides, own presentation storage, discover or
rebuild MCP tools, or register presentation tools with Mastra.

- `serviceUrl` is the dbx-slides origin used for the viewer, editor, and
  `POST /api/actions/deck.list`. Query values such as `user` are preserved.
- `defaultPresentationId` optionally selects a deck when the host route has no
  selection.
- `mcpUrl` selects a Streamable HTTP endpoint. When omitted, the plugin uses
  `/mcp` on `serviceUrl`. Set it to `false` when the configured service does not
  expose MCP.

## Forward native HTTP and MCP requests

The local AppKit routes are:

- `POST /api/presentation/decks`
- `GET`, `POST`, and `DELETE /api/presentation/mcp`

MCP request and response bodies, headers, session identifiers, query values,
and streaming responses pass through the HTTP proxy unchanged. Authentication
and protocol semantics remain owned by the upstream service.
