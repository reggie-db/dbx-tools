# @dbx-tools/ui-presentation

Browser-only presentation UI. `usePresentationInstanceId()` creates a fresh mount identity independent of copied session storage. It is not a caller credential or a request id. The packaged browser engine contains viewer and editor primitives but excludes the Studio controller, local stores, accounts, and realtime rooms.

## View and export saved presentations

Mount `SavedPresentations` beneath an AppKit provider with the
`@dbx-tools/appkit-presentation` plugin registered:

```tsx
import { SavedPresentations } from "@dbx-tools/ui-presentation/saved";

function PresentationsPage() {
  return <SavedPresentations />;
}
```

The component reads the plugin's published client configuration and displays
its native saved-deck catalog, isolated viewer, Open action, and PDF export.
Controls reflow on mobile. To keep selection in a host route, pass
`presentationId` and `onPresentationChange`; routing stays in the host.
Missing ids are not replaced with the default presentation. Viewing
and exporting always use the selected saved deck.

The `/saved` entrypoint does not import the editable browser engine. Use it for
iframe-hosted viewing and download screens without loading editor internals.

## Create isolated editor state

```tsx
import { usePresentationInstanceId } from "@dbx-tools/ui-presentation";

function PresentationSurface() {
  const instanceId = usePresentationInstanceId();
  return <section data-presentation-instance={instanceId} />;
}
```

Browser code may share document and operation types through `@dbx-tools/shared-presentation`. It must not import the Node runtime, server export engine, credentials, host filesystem, Studio shell, room streams, sharing, or account features.

`createPresentationEditorSession(presentationId, revision)` creates one in-memory state owner per live mount. Its instance identity is fresh, pending request identifiers are separate, reconnect within the same mount keeps that mount's identity, and disposal clears only that instance. The session never reads or writes `sessionStorage`, `localStorage`, room admission, or a shared retire list.

`PresentationEditorController` uses an injected authorized host client for inspect, apply, focus refresh, and artifact resolution. A conflict refreshes the current accepted revision but retains the pending local mutation for explicit reconciliation. Request generations fence delayed loads, and disposal prevents late responses from changing the unmounted instance.

`PresentationEditorStatus` renders no normal-state explanation. On conflict it states that local changes remain and offers `Review latest` and `Discard local changes`. On save failure it shows the actual error and `Retry save`; it does not leave an indefinite progress indicator. Undo history belongs to the current editor instance and accepted request IDs. If another caller advances the revision, undo returns a conflict and requires explicit reconciliation rather than overwriting their work.

There is no live collaboration, presence, room admission, shared autosave queue, public sharing, or access-request flow. Multiple tabs coordinate only through authorized reads and revision-checked writes.

## Host the MCP App guest

`PRESENTATION_GUEST_HTML` is a generated self-contained MCP App bundle built from the official guest `App` and `PostMessageTransport`. Run `bun scripts/presentation-guest/build.ts` after changing its entrypoint and `bun scripts/presentation-guest/build.ts --check` for freshness. The guest has no runtime source path or external script dependency and calls only the presentation operation names allowed by its host.

The saved-deck viewer uses the native presentation runtime in an isolated frame.
Authoring tools remain owned by the native MCP, and server operations remain
authorized by the host. Browser code must not import the server engine artifact
or `@dbx-tools/presentation`.
