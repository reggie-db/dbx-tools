# @dbx-tools/appkit-slides

Embed dbx-slides in an AppKit application. The plugin publishes a same-origin
editor/viewer host, forwards native deck actions and MCP, and supplies the
trusted application identity for user-isolated storage.

## Start a managed runtime

```ts
import { lakebase, server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";
import { mastra } from "@dbx-tools/appkit-mastra";
import { slides } from "@dbx-tools/appkit-slides";

await appkit.createApp({
  plugins: [server(), lakebase(), slides(), mastra()],
});
```

The first deck action, editor or agent request calls `@dbx-tools/slides`' native
`start()`. Concurrent requests share startup. The native package installs its
pinned GitHub runtime artifact and resolves its dependencies through the configured
package registry. It selects a random loopback port, waits for MCP readiness and
returns a closeable handle. Importing
the plugin and starting AppKit do not install or launch slides. Failed startup
returns a sanitized service-unavailable response; later requests can retry.
An unexpected runtime exit also permits a later restart.

The native package owns release verification, installation locking, caching,
skill snapshots, startup timeouts and process shutdown. The plugin does not
look up GitHub's latest release, install a binary or run a source checkout.
Use an independently running service for native slides development.

Configure native startup and server options through `runtime`:

```ts
slides({
  runtime: {
    startupTimeoutMs: 300_000,
    options: {
      fileStorageDir: "/persistent/slides",
      postgresSchema: "presentations",
    },
  },
});
```

The option types come from `@dbx-tools/slides`; its defaults and validation apply.
AppKit owns the listener port, base path and PostgreSQL credentials, so callers
cannot override them. Without Lakebase, file storage defaults to
`.dbx-tools/slides` under the application working directory. The seed deck is not
modified. Startup cancellation and application shutdown close the native handle.
The editor and viewer do not need Chromium. Slide renders and deck covers do.

## Manage decks from the host page

Managed runtimes start with native `disableFileActions`, which hides the
editor's File menu, title field and file intake while keeping editing, autosave,
undo and exports. The plugin publishes `fileActions: "host"`, and
`SlidesDeckPicker` from `@dbx-tools/ui-slides` lists, creates, renames, copies,
trashes, restores and removes decks through the action routes. Set
`fileActions: "native"` or `runtime.options.disableFileActions: false` to keep
the editor's own file actions.

## Deck covers

Managed runtimes publish `covers: true` and serve `GET /api/slides/covers?deck=<id>`,
a JPEG of the first slide that is not skipped. The plugin reads the deck from the
native service as the caller on every request, so a deck the caller cannot open
answers 404 even when an image is stored. Browsers revalidate with an `ETag`.

The managed service has no thumbnail route, so a cover uses its native
`render.slide` action, which starts one Chromium process per render. The plugin
renders one cover at a time and skips rows that are no longer on screen. It
stores the result in the AppKit cache for each user until the cover slide or the
deck's look changes. Without a usable browser the route answers 204, the picker
keeps its icon, and the plugin waits 10 minutes before it tries that cover again.

## App-owned Lakebase storage

With native `lakebase()`, the plugin lazily prepares the dedicated `dbx_slides`
PostgreSQL schema through AppKit's `prepareLakebaseSchema`. It uses the existing
storage owner and explicit writer roles; it does not promote read-only roles or
`PUBLIC`. Schema preparation must succeed before broker authorization or launch.
Set `runtime.options.postgresSchema` to choose another dedicated schema.
There is no fallback to `public` or a principal-specific schema.

After preparation, the plugin authorizes a process-local credential consumer for
`POST /api/lakebase/connection`. The native runtime receives the endpoint and
ephemeral token through its startup options and IPC, never command arguments,
browser configuration or a token file. The broker uses the captured AppKit
Lakebase provider and app service identity; callers cannot select another
database or identity. Shutdown revokes access before closing the runtime.

Managed browser traffic uses `/api/slides/host/`, including assets and native
actions. The plugin validates the browser origin against the direct authority or
the Databricks ingress authority when the request carries the complete forwarded
OBO identity. It does not trust unauthenticated forwarding metadata. The proxy
then removes host OAuth, cookies and forwarded credentials and supplies the
trusted AppKit user identity.
Loopback addresses and broker tokens are not published to browsers. Native
slides owns deck storage and revision semantics.

## Load native skills progressively

No local skill mount is required. Mastra's shared `registerMCP` supplies the
read-only `mcp_list_skills` and `mcp_read_skill` tools using the standard MCP
Skills extension:

1. List metadata and choose a skill from its provider, name and description.
2. Read that skill's entrypoint URI with `mcp_read_skill`.
3. Request referenced files individually with its optional `ref` field.

Start with the native `dbx-slides-authoring` skill for targets, template/brand
reuse and revision ordering. Native slides owns all skill content and its
commit-pinned snapshot. This package ships no copied skill or reference tree.
Mastra's native client handles manifests and digest checks. Dynamic skills
retain `verified: false`; reading a skill never executes its scripts or grants
permission to edit a deck.

## Build whole decks with an agent

`deckBuilder()` returns an agent definition that builds a new deck or makes bulk edits
to existing ones (adding multi-slide sections, combining or splitting decks, reordering
sections, or updating many slides) from one request and any attached files. It follows
the native `dbx-slides-whole-deck` and `dbx-slides-bulk-edit` skills. It plans the slide
sequence first, fills the skills' editorial layouts and deck templates in place, runs
writes from Code Mode, looks at the rendered result and fixes problems. It reuses a saved
brand, or creates one, when `generator()` is registered, and places the photos that brand
collected from the official website. It cannot change or regenerate a saved brand.

If a delegated build fails after it started a deck, the calling agent receives the deck's
link with the error. The deck keeps every change saved up to that point.

A run is not finished until the deck validates, has no severity 3 lint finding and
has no empty placeholder. A second model then looks at every slide, up to twice, and
sends back problems such as unreadable text or badly cropped images. If the review
cannot run, the valid deck is delivered without it and a warning is logged.

### Build a deck from the command line

`dbx slides` builds one deck on this computer and writes its slide images, contact sheet
and document. It installs what it needs the first time you run it.

```sh
dbx slides "A 12 slide plan for Acme's store launch" --profile <name> \
  --brand ./acme/brand-package.json --file plan.md --export pptx --output ./acme-deck
```

`--brand` takes what `dbx brand` wrote. Without it the builder researches the brand and
saves it beside the deck for next time. `@dbx-tools/appkit-slides/deck-build` exposes the same
`buildDeck(request, options)` to scripts.

Add `@mastra/quickjs` to the app's own dependencies. It runs the Code Mode programs
and is an optional peer, so a deployed app does not install it otherwise. Without it
the builder starts but calls every tool one at a time.

```ts
mastra({
  codeMode: "auto",
  agents: {
    support: { instructions: "...", agents: ["deck_builder"] },
    deck_builder: deckBuilder(),
  },
  mcp: { featuredAgents: ["deck_builder"] },
});
```

Chat with it directly, let another agent delegate to it, or call it from an MCP
client. A deck takes several minutes. GPT-6 Luna builds it and Claude Opus 5.5 reviews
it; when a model is rate limited or fails, the step moves to the next one. Pass
`deckBuilder({ model: ["...", "..."] })` to change the building models; they must accept
images. A model picked in chat does not change the builder.

## Saved images

The native `deck_asset_add` tool accepts a `file-ref:` reference in its `file`
argument. The plugin resolves it as the call leaves the app. With
[`@dbx-tools/appkit-generator`](../appkit-generator), an agent can pass a saved
brand's `fileRef` as the `file` of the native asset tool to put the real logo on
a deck. The reference stays in chat history and approval cards. A call with a
reference the caller cannot use fails.

## Agent tools and approval

Managed slides automatically supplies its Streamable HTTP endpoint to Mastra
through `MastraMcpProvider`. Native discovery preserves published tools, schemas
and server instructions. The shared registration caches tool definitions and
reuses native clients per application user; it does not cache skill bodies or
authorization decisions. Readiness failures stop a turn before model execution,
including durable turns. Clients disconnect at application shutdown.

Reading, creating, copying, and editing decks run without asking, including
revision increments and saved versions. Deleting or trashing content, restoring an
earlier version, sharing, publishing, comments, templates, and account or
administration tools ask for approval each time. Tools without explicit safety
annotations also ask.

When the native schema declares `targetDeck`, carry the created deck's returned
id on every subsequent read, revisioned write and final check. Creation and
browser selection do not retarget an MCP session. Do not invent undeclared
fields for older independently managed servers.

Set `agentTools: false` to disable inherited discovery, or use
`ambientTools: false` on an individual Mastra agent. Set `mcpUrl: false` to
disable both discovery and the raw MCP proxy. `mcpUrl` otherwise overrides the
native endpoint when needed.

## Connect an independently managed service

```ts
slides({
  serviceUrl: new URL("https://slides.example/"),
  mcpUrl: new URL("https://slides.example/mcp"),
  agentTools: true,
});
```

External services do not launch a managed runtime and default to
`fileActions: "native"`. Start such a service with `--disable-file-actions` and
set `fileActions: "host"` to manage decks from the page instead. `serviceUrl` is the
browser-reachable viewer/editor URL and upstream for native `deck.list`.
Existing query values are preserved. `defaultDeckId` selects a deck when the
host route has no selection. External agent discovery requires explicit opt-in
and a compatible native MCP endpoint.

The local routes are `POST /api/slides/actions/<action>` for each native deck
action in `SLIDES_DECK_ACTIONS` (list, create, copy, rename, trash, restore and
remove) and, when enabled, `GET`, `POST` and `DELETE /api/slides/mcp`. Other
native actions are not reachable through the action routes. The `deck` query
value selects the deck a request runs against. The MCP proxy preserves protocol bodies, session
identifiers, query values and streams. Upstream authentication and protocol
semantics remain native; the plugin maintains no action-to-tool adapter.
