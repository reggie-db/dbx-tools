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
import { Button } from "@databricks/appkit-ui/react";
import { BrandPicker } from "@dbx-tools/ui/react";
import "@dbx-tools/ui/styles.css";
```

Import primitives directly from AppKit UI. Use `@dbx-tools/ui/react` for `BrandPicker` and shared controls.
`./styles.css` provides Tailwind, Streamdown, code-block, brand-token bridge,
compact menu, and unobtrusive application scrollbar styles for dbx-tools UI
packages.

`Activity` presents one ordered recursive stream independently of its transport.
Pass stable `ActivityItem` ids, observable statuses, optional semantic `icon`,
child events, and lazy `renderDetails` callbacks. `presentation="compact"`
uses a collapsible root; `"expanded"` opens the timeline without changing order.

The root expand-all/collapse-all control applies to nested activity and newly
paged rows, not JSON nodes or approval controls. Per-row choices override the
current automatic `defaultOpen`; a later root all-choice clears row overrides.
Manual expansion stays visible after completion. A child's `defaultOpen` applies
only within an open parent; streamed updates never open a closed root or ancestor.
Opening a row manually scrolls only as needed to reveal it within its scroll
containers. Automatic expansion and streamed updates do not trigger this reveal.
Single status updates omit disclosures;
expandable operations retain their row headers.

The caller supplies the overall run status: a failed child remains reviewable
without failing a continuing run. Fatal `error` text stays visible when collapsed.
Lists mount at most 40 entries per level. Deferred `getChildren` and
`renderDetails` stay uncalled until opened, including under the root control.

Known semantic icons and running labels pulse together with a stable id-derived
phase; unknown running rows use a spinner. Pending and terminal rows stay static,
and reduced motion disables both animations. Optional caller-formatted `elapsed`
is right-aligned outside live announcements. Callers must omit unavailable timing
rather than derive it from the root duration.

`RecordPreview` displays nested objects and arrays in one labeled table. It also
expands complete JSON object or array strings, including repeated JSON string
encoding, at each nested field. Markdown inside decoded fields keeps its
headings, lists, and tables. The JSON toggle preserves the original payload. Supply `header` to place its
minimal braces control beside a payload label; `defaultRaw` starts with source
when the same data already has a semantic presentation. Both views share the
component's existing state and preview bounds.
Malformed or truncated JSON remains text; the preview does not repair missing
content.

### Pick and manage named items

`ItemList` is a searchable list of named items with an optional create row,
inline rename, and a per-row action menu. It holds only interaction state; the
caller owns the items and their side effects. Pair it with `ResponsivePopover`,
which opens an anchored popover on wide screens and a bottom sheet below 768
pixels, for a compact switcher:

```tsx
import { ItemList, ResponsivePopover } from "@dbx-tools/ui/react";

<ResponsivePopover open={isOpen} onOpenChange={setOpen} label="Projects" trigger={button}>
  <ItemList
    label="Projects"
    items={projects}
    activeId={currentId}
    onSelect={(item) => selectProject(item.id)}
    onRename={(item, name) => renameProject(item.id, name)}
    onCreate={(name) => createProject(name)}
    createLabel="New project"
    actions={() => [
      {
        id: "delete",
        label: "Delete",
        confirmLabel: "Confirm delete",
        destructive: true,
        onSelect: (item) => deleteProject(item.id),
      },
    ]}
  />
</ResponsivePopover>;
```

Arrow keys move between rows, F2 renames the focused row, Enter saves a name,
and Escape cancels. An action with `confirmLabel` needs a second selection.
The same building blocks are exported separately: `InlineRenameInput` for an
in-place name field and `ConfirmMenuItem` for a two-step destructive menu
entry. `FormSection`, `TextField`, and `ColorField` compose settings editors
such as `BrandPicker`.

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

`colors.chart` may also declare `categorical` (2 to 12 roles), `diverging`
(`negative`, `neutral`, `positive`), and `status` (`success`, `warning`,
`error`, `info`) roles. Each role pairs a `fill` with the `foreground` used for
labels drawn on it and may add `encoding` hints: `line` dash, point `marker`,
and fill `pattern`. Mastra chart specs use categorical roles as the series
cycle, diverging roles for waterfall rises and falls, and a status role only for
a series the planner explicitly marks with that status; sign and growth never
imply status. Without declared roles, native AppKit chart colors apply. Axis,
grid, and tooltip colors follow the active appearance group.

Complete light and dark appearance groups remap AppKit's neutral, filled, and
focus tokens. Each group declares page, surface, and muted fills with their text
colors, a border, and a focus color; `primary` and `accent` fills are optional
and always carry their label color. An omitted group keeps native AppKit
neutrals for that appearance, and light values are never used in dark mode. A
`.light` or `.dark` root class pins the appearance; otherwise the system
preference applies.

```tsx
const paired = parseBrandContext({
  colors: {
    appearances: {
      dark: {
        page: { fill: "#0B1620", foreground: "#F2F5F8" },
        surface: { fill: "#132331", foreground: "#F2F5F8" },
        muted: { fill: "#1B2E3E", foreground: "#A9B8C6" },
        border: "#2A3F52",
        focus: "#7FB2EE",
      },
    },
  },
});
```

`BrandProvider` registers each declared `typography.faces` entry with its weight
and style. Faces with a SHA-256 digest are fetched, verified, and registered
from the verified bytes; a failed request, digest mismatch, or decode failure
leaves the CSS stack in use. `onFontsLoaded` receives one result per face for
the current context, and faces are removed when the context changes or the
provider unmounts. The legacy single `webFont` is loaded only when no faces are
declared.

`BrandIcon` and `BrandLogo` accept `placement="primary"`: artwork recorded as
`onPrimary: "backed"` is drawn on the brand background, and pixels are never
altered. When a package records no dark variant, the light artwork is shown and
the image carries `data-brand-dark-fallback`.

`BrandPicker` edits text and code font stacks alongside identity and colors.
Host styles should inherit `var(--font-sans)` rather than hard-code a body font;
the brand bridge updates that token when the active brand changes. Font stacks
use fonts available to the browser; the picker does not download font files.
Editing an artwork reference by hand drops that asset's recorded availability,
because the new value has no source evidence.

## Authentication

```tsx
import { AuthGate, PasskeyManager } from "@dbx-tools/ui/auth/react";
```

For optional gates, `useAuthGateStatus` from `@dbx-tools/ui/react` uses the
session checked by `AuthGate`, the AppKit plugin config, or the standalone
proxy's `Server-Timing` marker. Its `storageKey` scopes keys by signed-in email
and returns `undefined` while a gated identity is unknown. Ungated hosts keep
the original keys, including platform requests where status reports `enabled: false`.
Without a plugin or enclosing `AuthGate`, detection depends on the marker being
on the page response. It survives the browser cache and a service worker that
returns the original response. If a service worker builds a new response without
that header, the page is treated as ungated and uses the original keys.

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
`persistence={false}` to disable browser storage. On touch surfaces, regular
table gestures scroll rows vertically without shifting the table horizontally;
column drag handles and resizers retain their explicit touch interactions.

Set a column's `meta.headerFilter`, or `headerFilters` keyed by column id, to
show a filter in its header:

- `multi-select` keeps rows that match any selected option. Values are compared
  as whole strings. For an array cell, one matching entry is enough.
- `number` keeps rows whose value is at least the number entered. Rows with an
  empty or non-numeric value are hidden while the filter is set.
- `text` uses the filter TanStack Table picks for the column, which is a
  case-insensitive substring match for string values. Set `filterFn` on columns
  that hold other types.
- `date` needs a column `filterFn` that calls `matchesDataTableDateFilter`.

A `filterFn` on the column or in `defaultColumn` replaces the `multi-select` and
`number` behavior. Clearing a filter shows all rows again.

### Load rows in pages

Pass `onLoadMore` and `hasMore` when the server holds more rows than `data`.
The table calls `onLoadMore` as the user nears the last loaded row. Append the
page to `data` and return a promise that settles when it is loaded:

```tsx
<DataTable
  id="journal"
  data={rows}
  columns={columns}
  getRowId={(row) => row.id}
  hasMore={rows.length < total}
  totalRows={total}
  onLoadMore={async () => {
    const page = await fetchJournal({ offset: rows.length });
    setRows((current) => [...current, ...page]);
  }}
/>
```

- Give the table a bounded height. In a container that grows with its content,
  the end is always in view and every page loads.
- Only one `onLoadMore` call runs at a time. Set `loading` while you replace the
  rows, for example after a new server search, to pause paging.
- Appending rows keeps the scroll position. Rows count as appended when the
  earlier rows are the same objects. Pass `getRowId` if you rebuild them.
- A rejected promise shows a Retry button. The table does not retry by itself.
- A Load more rows button follows the last row. After a page that adds no
  visible rows, the table waits for that button instead of requesting another.
  If you used the button, it stays as All rows loaded after the last page.
- Sorting and header filters apply to the loaded rows. For the full result, use
  `sorting` and `columnFilters` with their change callbacks and query the
  server.

While more rows exist, the default summary says how many are loaded, such as
`100 of 600000 rows loaded`, or `100 rows loaded` without `totalRows`. Pass
`summary` to replace it, or `summary={null}` to hide it.

## Package exports

- `./react`, `./styles.css`: common AppKit UI foundation.
- `./branding/react`, `./branding/browser`, `./branding/assets`: brand runtime and assets.
- `./auth/react`: passwordless sign-in and passkey management.
- `./email/react`, `./email/styles.css`: approval, preview, and compose UI.
- `./search/react`, `./search/styles.css`: Databricks AI Search controls and state.
- `./table/react`, `./table/styles.css`: reusable persisted and lazy-rendered data table.
