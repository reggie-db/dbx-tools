# @dbx-tools/shared-slides

Browser-safe configuration, response validation, URL builders, and bridge
messages for an external slides service.

## Validate a native deck list

```ts
import { SlidesDecksSchema } from "@dbx-tools/shared-slides";

const decks = SlidesDecksSchema.parse(await response.json());
```

The schema keeps the fields a deck picker needs (`id`, `title`, `slides`,
`revision`, `updatedAt`, and `trashedAt` for trashed decks) and strips
additional upstream fields. It does not duplicate the external document,
storage, rendering, or MCP contracts.

## Call deck actions

`SLIDES_DECK_ACTIONS` is the allowlist of native actions the AppKit plugin
forwards: `deck.list`, `deck.create`, `deck.copy`, `deck.rename`, `deck.trash`,
`deck.restore`, and `deck.remove`. `SLIDES_DECK_ACTION_SCHEMAS` holds the input
and output schema of each. Every write carries the `baseRevision` the caller
read; a stale value is refused with status 409, which `SlidesActionErrorSchema`
parses.

```ts
import { slidesActionUrl } from "@dbx-tools/shared-slides";

await fetch(slidesActionUrl("/api/slides", "deck.rename", deckId), {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "Q4 review", baseRevision: deck.revision }),
});
```

## Build proxy and iframe URLs

```ts
import { slidesFrameUrl, slidesMcpUrl } from "@dbx-tools/shared-slides";

const mcpUrl = slidesMcpUrl();
const iframeUrl = slidesFrameUrl(serviceUrl, deckId, "editor");
```

Frame URL builders preserve query values already present on `serviceUrl`, such
as the local viewer's `user` identity, and add the selected deck and starting
slide.

`slidesCoverUrl(basePath, deckId)` addresses the first-slide image the plugin
serves when its client configuration has `covers: true`. It answers 204 when the
deck has no image to show.

## Read the editor's save state

The embedded editor publishes a version 1 `postMessage` bridge when it shares
the page's origin. `parseSlidesBridgeMessage` validates its `ready`, `state`,
and `response` messages; `slidesBridgeRequest` builds the `prepare-navigation`
request that makes the editor flush pending saves before the host changes
decks.

## Choose who owns file actions

`SlidesClientConfigSchema` publishes `fileActions`: `native` when the embedded
editor lists, names, creates, and deletes decks through its File menu, or
`host` when the embedding page owns those actions through `SlidesDeckPicker`.
