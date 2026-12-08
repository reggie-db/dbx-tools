# @dbx-tools/ui-presentation

Render a compact HTTP-backed deck selector and the owning presentation
application in an iframe.

## Mount the presentation host

```tsx
import { PresentationHost } from "@dbx-tools/ui-presentation";

function PresentationsPage() {
  return <PresentationHost />;
}
```

`PresentationHost` reads the AppKit plugin client configuration and calls the
same-origin deck-list proxy.

## Keep selection in the host route

Pass `presentationId` and `onPresentationChange` when the host route owns deck
selection. At widths above 767 pixels, the iframe opens the external native
editor. At 767 pixels and below, it opens only the external viewer.

This package does not implement editing, rendering, export, persistence, MCP
Apps, or presentation document state.
