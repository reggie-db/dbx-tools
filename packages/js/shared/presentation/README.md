# @dbx-tools/shared-presentation

Browser-safe configuration, response validation, and URL builders for an
external presentation service.

## Validate a native deck list

```ts
import { PresentationDecksSchema } from "@dbx-tools/shared-presentation";

const decks = PresentationDecksSchema.parse(await response.json());
```

The schema validates only the `id` and `title` fields needed by the selector and
strips additional upstream fields. It does not duplicate the external document,
action, storage, rendering, or MCP contracts.

## Build proxy and iframe URLs

```ts
import { presentationDeckListUrl, presentationFrameUrl } from "@dbx-tools/shared-presentation";

const listUrl = presentationDeckListUrl();
const iframeUrl = presentationFrameUrl(serviceUrl, deckId, "editor");
```

Frame URL builders preserve query values already present on `serviceUrl`, such
as the local viewer's `user` identity, and add the selected deck and starting
slide.
