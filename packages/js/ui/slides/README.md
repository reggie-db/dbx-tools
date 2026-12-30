# @dbx-tools/ui-slides

Embed the native slides editor on desktop and the native viewer on mobile, with
a deck picker that lists, searches, creates, renames, copies, and deletes decks
from the host page.

## Mount the slides host

```tsx
import { SlidesHost } from "@dbx-tools/ui-slides";

function SlidesPage() {
  return <SlidesHost />;
}
```

Import the stylesheet once after Tailwind and your AppKit UI theme, so Tailwind
generates the classes these components use:

```css
@import "@dbx-tools/ui-slides/styles.css";
```

`SlidesHost` reads the AppKit plugin client configuration, loads the current
user's decks, and starts the iframe without host-side data plumbing. It hides
the frame until the selected deck is loaded and provides a retry state if deck
discovery fails.

## Theme and full screen

The frame follows the page's light or dark: a `light` or `dark` class on the root
element wins, otherwise the system setting. It also receives the active
`BrandProvider`'s body, heading, and monospace font names, plus the host's resolved
AppKit surface, button, border, and notification colors. These change only the
controls around the slides. Each deck keeps its own colors and typefaces.

Pass `themeTokens` to `SlidesHost` or `SlidesProvider` to override supported native
chrome tokens. Font faces loaded in the parent are not inherited by an iframe;
provide font-only stylesheet URLs when the frame needs those files:

```tsx
<SlidesHost themeTokens={{ fontStylesheets: ["/fonts/brand.css"] }} />
```

The host must serve that stylesheet. Without a matching font face, the frame
uses the next available family in the supplied font stack.

The viewer's own full screen button fills the screen. Where the browser cannot do
that for a frame, such as on an iPhone, the page shows the slide alone with a
close button. Turn the phone to make the slide larger. Tap the right or left
half, or swipe, to move between slides.

## Notifications

Slide notifications appear through AppKit's `Toaster`. Progress updates replace
the same toast, persistent notices remain until resolved or dismissed, and
actions such as Undo and Retry are sent back to the active frame. Messages from
other windows or origins are ignored. Replacing the frame clears its notices.

Pass `notifications="native"` to keep notifications inside dbx-slides instead.
The host renders its own scoped toaster; no application-level toaster setup is
required.

## Manage decks from the host

When the plugin publishes `fileActions: "host"` (the managed runtime default),
the embedded editor hides its own File menu, title field, and file intake.
`SlidesDeckPicker` takes over. Its trigger is the open deck's title, with the
editor's save state beside it. The panel opens as a popover on desktop and a
bottom sheet on mobile, and offers:

- Search, with arrow-key navigation and Enter to open.
- New presentation, which asks for a name first, so cancelling creates nothing.
- Rename inline from the row menu or with F2.
- Make a copy.
- Move to trash, with Undo. Delete forever is available only in the Trash view
  and needs a second selection.

With the managed runtime, each row shows the deck's first slide. The image loads
when the row is on screen and is requested again only after the deck changes. A
presentation icon shows while it loads, for decks in the trash, and when the
image is not available.

Before the picker changes decks, it asks the editor to finish saving. If the
editor reports unsaved or failed changes, the deck stays open and the picker
offers Retry save or Stay here. It never discards edits. Writes use the
revision from a fresh list; when another session changed the deck, the picker
refreshes the list and asks the user to try again.

When the service keeps its own file actions (`fileActions: "native"`), the
picker only switches decks on mobile and in the expanded view; use the
editor's File > Open control on desktop.

## Place the picker in your own layout

```tsx
import { SlidesDeckPicker, SlidesFrame, SlidesProvider } from "@dbx-tools/ui-slides";

function SlidesPage() {
  return (
    <SlidesProvider>
      <header className="flex items-center gap-2 border-b p-2">
        <SlidesDeckPicker />
        <ShareButton />
      </header>
      <SlidesFrame />
    </SlidesProvider>
  );
}
```

`SlidesProvider` owns the deck list, the iframe, and the editor's save state.
`SlidesDeckPicker` and `SlidesFrame` can render anywhere beneath it.
`SlidesSaveStatus` shows the save state alone, and `useSlides()` exposes the
same deck actions to custom controls.

## Keep selection in the host route

Pass `deckId` and `onDeckChange` to `SlidesHost` or `SlidesProvider` when the
host route owns deck selection. A window at most 767 pixels wide, or a phone on
its side, opens only the external viewer. Opening the deck picker reads the deck
list again, and the viewer reloads when the open deck has changed.
