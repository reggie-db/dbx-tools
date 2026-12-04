# @dbx-tools/appkit

Configure Databricks AppKit before plugin startup and use typed request context,
plugin lookup, Lakebase setup, and SDK cancellation from backend code.

## Quick start

```ts
import { lakebase, server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";

await appkit.createApp({
  plugins: [server(), lakebase()],
});
```

The wrapper resolves enabled configuration and OTLP endpoints before AppKit
initializes telemetry and plugins, then preserves AppKit's typed plugin export
map.

## Choose native AppKit or this package

Use native AppKit when required environment values already exist before
`createApp()`. Use this package when startup must resolve Lakebase settings,
bundle or application configuration, sibling plugins, request context outside
handlers, or Databricks SDK cancellation.

The [AppKit backend guide](../../../../docs/appkit-backend.md) covers
auto-configuration, filesystem caching, Lakebase grants, identity selection,
execution context, and plugin lookup.

## Reference

- [Generated API reference](https://docs.dbx.tools/api/appkit/)
- [AppKit Mastra integration](../appkit-mastra)
- [Lakebase runtime](../lakebase)
