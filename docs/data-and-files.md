# Work with Databricks files

Choose native AppKit Files or a portable Databricks filesystem based on whether
the application serves files or gives an agent a workspace.

## Choose file access

Use AppKit's Files plugin when application routes or UI components need
governed Unity Catalog volume operations.

Use [`DatabricksFileSystem`](../packages/js/node/databricks/README.md) when a
backend library or Mastra workspace needs the shared `FileSystem` contract over
Workspace files, Unity Catalog volumes, or DBFS.

Use [`LocalFileSystem`](../packages/js/node/fs/README.md) for files on the
application host.

## Read and write a Unity Catalog volume

```ts
import { DatabricksFileSystem } from "@dbx-tools/databricks";

const files = new DatabricksFileSystem({
  root: "main.default.assets",
});

await files.writeFile("reports/latest.txt", "ready");
const report = await files.readFile("reports/latest.txt", { encoding: "utf8" });
```

Three-part volume names normalize to `/Volumes/<catalog>/<schema>/<volume>`.
Workspace paths, user-home paths, and DBFS paths use their corresponding
Databricks APIs.

## Give a Mastra agent file tools

Mount a `FileSystem` through the Mastra workspace when the agent needs to read
or write files during a turn. AppKit's Files plugin remains the better choice
for browser routes and UI components.

Configure approvals through Mastra workspace-tool policy when file mutations
require review.

## Read the package guides

- [`@dbx-tools/databricks`](../packages/js/node/databricks/README.md)
- [`@dbx-tools/shared-fs`](../packages/js/shared/fs/README.md)
- [`@dbx-tools/fs`](../packages/js/node/fs/README.md)
- [`@dbx-tools/appkit-mastra`](../packages/js/node/appkit-mastra/README.md)
