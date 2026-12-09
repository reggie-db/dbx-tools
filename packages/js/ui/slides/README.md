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

`SlidesHost` reads the AppKit plugin client configuration, loads the current
user's decks, and starts the iframe without host-side data plumbing. It hides
the frame and selector until the selected deck is loaded and provides a retry
state if deck discovery fails.

## Keep selection in the host route

Pass `deckId` and `onDeckChange` when the host route owns deck
selection. At widths above 767 pixels, the iframe opens the external native
editor; use its File > Open control to switch decks. At 767 pixels and below,
it shows a deck selector and opens only the external viewer. The mobile
Expand slides control fills the app viewport even on mobile browsers that do
not implement fullscreen for an iframe. Resizing across the breakpoint keeps
the selected deck.

This package does not implement editing, rendering, export, persistence, MCP
Apps, or slides document state.
