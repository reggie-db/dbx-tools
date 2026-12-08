# @dbx-tools/ui-slides

Render a compact HTTP-backed deck selector and the owning slides
application in an iframe.

## Mount the slides host

```tsx
import { SlidesHost } from "@dbx-tools/ui-slides";

function SlidesPage() {
  return <SlidesHost />;
}
```

`SlidesHost` reads the AppKit plugin client configuration and calls the
same-origin deck-list proxy.

## Keep selection in the host route

Pass `deckId` and `onDeckChange` when the host route owns deck
selection. At widths above 767 pixels, the iframe opens the external native
editor. At 767 pixels and below, it opens only the external viewer.

This package does not implement editing, rendering, export, persistence, MCP
Apps, or slides document state.
