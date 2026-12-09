# @dbx-tools/ui-slides

Embed the native slides editor on desktop and a deck selector with the native
viewer on mobile.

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
editor; use its File > Open control to switch decks. At 767 pixels and below,
it shows a deck selector and opens only the external viewer. Resizing across
the breakpoint keeps the selected deck.

This package does not implement editing, rendering, export, persistence, MCP
Apps, or slides document state.
