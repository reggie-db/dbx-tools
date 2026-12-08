# @dbx-tools/shared-slides

Browser-safe configuration, response validation, and URL builders for an
external slides service.

## Validate a native deck list

```ts
import { SlidesDecksSchema } from "@dbx-tools/shared-slides";

const decks = SlidesDecksSchema.parse(await response.json());
```

The schema validates only the `id` and `title` fields needed by the selector and
strips additional upstream fields. It does not duplicate the external document,
action, storage, rendering, or MCP contracts.

## Build proxy and iframe URLs

```ts
import { slidesDeckListUrl, slidesFrameUrl } from "@dbx-tools/shared-slides";

const listUrl = slidesDeckListUrl();
const iframeUrl = slidesFrameUrl(serviceUrl, deckId, "editor");
```

Frame URL builders preserve query values already present on `serviceUrl`, such
as the local viewer's `user` identity, and add the selected deck and starting
slide.
