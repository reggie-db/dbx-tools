# @dbx-tools/ui

Use this React package for the shared Databricks AppKit UI foundation, branding,
passwordless authentication, reusable data tables, email surfaces, and
Databricks AI Search controls.
Import only the subpaths that your browser application uses.

Structured browser records can use `browserStorageFileSystem()` with
`readBrowserRecord()` and `writeBrowserRecord()`. The `auto` selector prefers
local storage and falls back to session storage when local access is blocked.
Keep simple synchronous scalar preferences on `useStoredState()` or the direct
storage helpers instead of adding asynchronous filesystem hydration.

## Foundation

```tsx
import { Button, BrandPicker } from "@dbx-tools/ui/react";
import "@dbx-tools/ui/styles.css";
```

`./react` re-exports Databricks AppKit UI primitives and adds `BrandPicker`.
`./styles.css` provides Tailwind, Streamdown, code-block, brand-token bridge,
compact menu, and unobtrusive application scrollbar styles for dbx-tools UI
packages.

`Activity` presents ordered work independently of its transport. Pass stable
`ActivityItem` ids, observable statuses, optional child events, and lazy
`renderDetails` callbacks. Set `presentation` to `compact` for a single expandable
status row, `expanded` for an open timeline, or `separate` to give reasoning its
own lane above calls.

The caller supplies the overall run status: a failed child
stays reviewable without marking a continuing run as failed. Fatal `error` text
remains visible even when the activity is collapsed. Lists initially mount the
latest 40 entries; earlier events stay available on demand.

The latest item's `headline` or title appears beside the root label, truncated to
one line. Earlier headlines stay in history instead of carrying over into newer
activity. Single step and event counts are omitted until there is more than one.
Single status updates have no disclosure, and single-child groups open directly
to their useful details rather than another identical row. Expanded activity is
slightly indented beneath the root. Running items use the same spinning indicator
as the root; queued items retain a static open circle. Animation respects reduced
motion preferences.

Pass `progress` only for work with a known total, such as completed targets or
fixed stages. Progress appears inside the expanded details; collapsed rows retain
their latest headline and an issue count. Open-ended calls show their current
status without a percentage.

`RecordPreview` displays nested objects and arrays in one labeled table. It also
expands complete JSON object or array strings, including repeated JSON string
encoding, at each nested field. Markdown inside decoded fields keeps its
headings, lists, and tables. The JSON toggle preserves the original payload.
Malformed or truncated JSON remains text; the preview does not repair missing
content.

The same entrypoint exports `BrowserDebugCaptureButton` and
`useBrowserDebugCapture`. They appear only when the AppKit server publishes the
debug-capture plugin configuration. Pass named CSS selectors through `targets`
to include component rectangles, scroll metrics, dataset state, or inline CSS
viewport variables in each browser event snapshot.

## Choose a UI package

- Use `@dbx-tools/ui` for common AppKit components, branding, authentication,
  data tables, email, and search. Import its base stylesheet and any feature stylesheet.
  Authentication components call [@dbx-tools/auth-gate](../../node/auth-gate)
  routes. Search components pair with [@dbx-tools/search](../../node/search)
  and use AppKit's published `aiSearch` client configuration.
- Use [@dbx-tools/ui-mastra](../mastra) with
  [@dbx-tools/appkit-mastra](../../node/appkit-mastra). Import the AppKit UI
  stylesheet before the Mastra stylesheet. Mount chat inside the application's
  authentication boundary. The client reads the plugin's published
  `clientConfig()` payload.

## Branding

```tsx
import { BrandProvider, BrandLogo } from "@dbx-tools/ui/branding/react";
import { applyBrandContext } from "@dbx-tools/ui/branding";
import { dbxToolsAssetDataUrls } from "@dbx-tools/ui/branding/generated";
```

Import `@dbx-tools/ui/branding/styles.css` for default brand variables. Static
SVG assets are exported under `@dbx-tools/ui/branding/assets/*`.

`BrandContext` can also publish an optional semantic typography and density
scale. Omitted fields leave existing component sizing unchanged.

```tsx
import { parseBrandContext } from "@dbx-tools/shared-core";

const brand = parseBrandContext({
  typography: {
    body: { size: 14, lineHeight: 20, weight: 400 },
    title: { size: 16, lineHeight: 22, weight: 600 },
    caption: { size: 12, lineHeight: 16, weight: 400 },
  },
  density: { controlHeight: 36, sectionSpacing: 12 },
  colors: {
    chart: { baseline: "#1B3139", expected: "#0E538B", range: "#00A972" },
  },
});
```

Applying this context publishes `--brand-font-body-*`,
`--brand-font-title-*`, `--brand-font-caption-*`, `--brand-control-height`,
`--brand-section-spacing`, and optional semantic chart variables alongside the
existing family and identity-color variables.

`BrandPicker` edits text and code font stacks alongside identity and colors.
Host styles should inherit `var(--font-sans)` rather than hard-code a body font;
the brand bridge updates that token when the active brand changes. Font stacks
use fonts available to the browser; the picker does not download font files.

## Authentication

```tsx
import { AuthGate, PasskeyManager } from "@dbx-tools/ui/auth/react";
```

These components consume the browser-safe `@dbx-tools/shared-auth` contracts and
the routes provided by `@dbx-tools/auth-gate`. Set `passkeyNamePrefix` on either
component to override the server-provided prefix used before the humanized tunnel
subdomain.

The Passkey button sits below Send code. During code verification, the key icon
beside the code field toggles enrollment after sign-in; it starts enabled when passkeys
are available. Email recovery remains available when a passkey is cancelled or
fails.

## Email

```tsx
import { EmailApprovalCard, EmailComposeView } from "@dbx-tools/ui/email/react";
import "@dbx-tools/ui/email/styles.css";
```

Email components consume `@dbx-tools/shared-email` and
`@dbx-tools/shared-email-template`. Transport and approval remain server concerns.

## Search

```tsx
import { SearchBox, SearchResults, useSearch } from "@dbx-tools/ui/search/react";
import "@dbx-tools/ui/search/styles.css";
```

Search components consume
[@dbx-tools/shared-search](../../shared/search) and AppKit's browser query
hook. Backend selection and workspace access remain in
[@dbx-tools/search](../../node/search).

## Data tables

```tsx
import { DataTable, type ColumnDef } from "@dbx-tools/ui/table/react";
import "@dbx-tools/ui/table/styles.css";

const columns: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "status", header: "Status" },
];

<DataTable id="jobs" data={rows} columns={columns} />;
```

`DataTable` uses TanStack Table for persisted sorting, filters, column
visibility, order, and sizes; lazy-rendered variable-height row scrolling;
header filters; and accessible row activation. State uses local storage by
default. Pass `persistence={{ storage: "session" }}` for tab-scoped state or
`persistence={false}` to disable browser storage.

## Package exports

- `./react`, `./styles.css`: common AppKit UI foundation.
- `./branding/react`, `./branding/browser`, `./branding/assets`: brand runtime and assets.
- `./auth/react`: passwordless sign-in and passkey management.
- `./email/react`, `./email/styles.css`: approval, preview, and compose UI.
- `./search/react`, `./search/styles.css`: Databricks AI Search controls and state.
- `./table/react`, `./table/styles.css`: reusable persisted and lazy-rendered data table.
