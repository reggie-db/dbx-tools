# @dbx-tools/shared-core

Use dependency-light utilities shared across browsers, workers, Node, Bun,
CLIs, and schema packages.

## Quick start

```ts
import { asyncUtils, errorUtils, json, stringUtils } from "@dbx-tools/shared-core";

const record = json.parseRecord(input);
const name = stringUtils.trimToUndefined(record?.name);
await asyncUtils.sleep(100, signal);
logger.warn("request failed", { message: errorUtils.errorMessage(error) });
```

Import the owning namespace or a conflict-free flat export. Node-only
filesystem, process, executable, and configuration helpers live in
`@dbx-tools/core`.

## Choose a utility

The [shared core guide](../../../../docs/shared-core.md) covers async control,
errors, JSON, strings, objects, options, networking, hashing, logging, tokens,
and browser-safe brand contracts.

## Reference

- [Generated API reference](https://docs.dbx.tools/api/shared-core/)
- [Node core package](../../node/core)
- [AppKit backend package](../../node/appkit)
