# @dbx-tools/appkit-generator

Generate researched brand contexts or provision a governed Databricks demo
environment from business questions. The package exposes every operation as an
AppKit tool and composes them through a registered Mastra workflow.

## Register the plugin

Register `webSearch()`, `generator()`, and `mastra()` in the same AppKit application. When
model inference belongs to a different workspace than application data, pass that explicit
operator-owned client as `modelWorkspaceClient`; the generator uses it for every structured and
image model call instead of the request or ambient workspace:

```ts
import { createApp, server } from "@databricks/appkit";
import { createWorkspaceClient } from "@dbx-tools/appkit";
import { generator } from "@dbx-tools/appkit-generator";
import { webSearch } from "@dbx-tools/appkit-web-search";
import { mastra } from "@dbx-tools/appkit-mastra";

const operatorModelClient = await createWorkspaceClient({ profile: "DEVELOPER" });

const appkit = await createApp({
  plugins: [
    server(),
    webSearch(),
    mastra(),
    generator({ modelWorkspaceClient: operatorModelClient }),
  ],
});

const generated = await appkit.generator.generateBrand({
  name: "Databricks",
  website: "https://www.databricks.com/",
});

const { brand: brandContext, sources } = generated;
```

The generated package contains:

- Canonical and short names, tagline, and description.
- Application colors and CSS font stacks.
- Audience, tone, writing principles, and patterns to avoid.
- Official website, documentation, and repository links when found.
- Logo, icon, and favicon URLs discovered from official page markup.
- Supplemental iOS and Android app references used for visual direction, and large photos from the
  official website and newsroom with their captions and pixel sizes.
- Source provenance, including whether each cited page was fetched.

The optional website disambiguates similarly named brands and is placed first
in the source candidates. Omit it when the brand has one clear public identity.

Saved brands retain their research events for later inspection. To research changes
to an existing saved brand, pass its `historyId` with the new request. Successful
updates replace that entry without creating a second brand; failed runs leave the
saved package unchanged. Manual changes through `updateBrandHistory()` retain the
original research sources and build events.

`deleteBrandHistory({ id })` removes one of the current user's saved brands and
returns the remaining list. Cancel an active update to that brand before deleting
it; unrelated background research does not prevent deleting or selecting brands.

## Export a brand package to disk

`exportBrandFromPrompt()` runs the same research outside an AppKit application and
writes `brand.yaml`, `brand-package.json`, `showcase.html`, and downloaded visual
references. `dbx brand` calls the same function.

```ts
import {
  BrandExportOptionsSchema,
  exportBrandFromPrompt,
} from "@dbx-tools/appkit-generator/brand-export";

const written = await exportBrandFromPrompt(
  "A neighborhood coffee company for morning commuters",
  BrandExportOptionsSchema.parse({ profile: "DEVELOPER", output: "branding/coffee" }),
);
console.log(written.brandYamlPath);
```

## Give the tools to an agent

The plugin implements AppKit's `ToolProvider`. A native AppKit agent can opt in
to individual generator tools:

```ts
import { createAgent } from "@databricks/appkit/beta";

export default createAgent({
  name: "Brand researcher",
  model: "databricks-gpt-6-1-sol",
  instructions: "Research and generate approved Databricks demo assets.",
  tools: (plugins) => ({ ...plugins.generator.toolkit({ prefix: "" }) }),
});
```

For a chat, prefer `brandGenerator()`, an agent definition that finds, creates, edits
and repairs saved brands. Another agent delegates to it, and each research stage
appears as a row under that call:

```ts
mastra({
  agents: {
    support: { instructions: "...", agents: ["brand_generator"] },
    brand_generator: brandGenerator(),
  },
});
```

Agents can discover saved brands with `list_brands`, read a complete package with
`get_brand`, and inspect the default context or canonical schema. Saved-brand
updates, artwork repair, deletion, and generation start/status/cancellation use
the same caller-scoped history and workflow as the browser.

The model never receives image bytes. Each saved image in a `get_brand` result
carries a `fileRef` instead. A plugin that accepts file references, such as
[`@dbx-tools/appkit-slides`](../appkit-slides), replaces it with the image when
the tool call leaves the app, and only for the user who saved the brand.

`generate_brand` waits for that durable workflow, streams native tool-progress
parts, and returns the completed package after saving it. Each progress part
retains the validated brand event in `event.data`, including stage, status, source,
and item counts. `start_brand_generation` returns immediately; read its events
with `get_brand_generation`. Cancelling observation does not cancel the durable
run; use `cancel_brand_generation` explicitly.

`create_brand` returns the caller's saved brand when one has that name, and otherwise
generates and saves it. Give it to agents that need a brand but must not replace one.

Read-only tools cover saved-brand reads and KPI research plus typed planning. Mutating tools
provision schemas, materialize data, and create dashboard or Genie assets under
the requesting user's OBO context. They are never auto-inherited.

Portable brands may specify `typography.display` separately from the body stack
and `voice.lexicon` for names that must not be renamed or translated. Generation
includes these when the research supports them.

## Stream progress in a browser

The plugin publishes its mounted base path through `clientConfig()` and serves
brand generation as Server-Sent Events. Use the browser-safe client instead of
hard-coding the route:

```ts
import {
  GENERATOR_PLUGIN_NAME,
  GeneratorPluginClient,
  type GeneratorClientConfig,
} from "@dbx-tools/shared-generator";
import { usePluginClientConfig } from "@databricks/appkit-ui/react";

export function useGenerateBrand() {
  const config = usePluginClientConfig<GeneratorClientConfig>(GENERATOR_PLUGIN_NAME);
  return async (name: string) => {
    if (!config) throw new Error("Generator plugin is unavailable");
    const client = new GeneratorPluginClient(config);
    for await (const event of client.generate({ name })) {
      if (event.type === "progress") updateActivity(event);
      if (event.type === "result") applyBrand(event.package.brand);
    }
  };
}
```

Progress stages report source search, page fetches, asset inspection, and
structured synthesis. Each event has a `status` of `running`, `complete`, `warning`,
or `error` for its stage; search and mobile-reference research can run concurrently. Events
include native search activity when the provider exposes it, discovered source
URLs, page reads, and image downloads. `detail` carries queries or additional
context and `url` identifies the current source. Providers without intermediate
search events report the actual request and its returned citations, not timed
placeholder updates. The terminal result includes the generated context and
source provenance.

Downloaded brand artwork is embedded as base64 PNG data URLs: logos fit within
1200 × 600 pixels, icons within 256 × 256, and favicons within 64 × 64. Mobile
references retain their source URL and include an embedded `dataUrl`; the
downloaded bytes are converted to JPEG within 1024 × 1024 for synthesis and
export. Inline SVG brand marks and ICO favicons are converted to PNG as well.
Conversion preserves aspect ratio, does not enlarge small images, and
bounds decoded inputs to 16 megapixels and each output to 1 MiB. Unreadable or
unsupported artwork emits a warning and retains its source URL rather than
failing generation. Previously generated packages are not rewritten.

Each logo and icon records per-variant `availability`: `verified` for artwork
found in official markup or a selected store icon, `placeholder` when an icon
stands in for a missing logo or a monogram is derived, `generated` for image
generation output, and `repaired` for an explicit repair. Discovery is
light-only, so dark variants are recorded as `absent` rather than copied from
light artwork. Share-preview images (`og:image`, `twitter:image`) are never
used as logos or icons. Image generation runs only when sources supplied no usable
artwork, and repair keeps untouched variants and their evidence.

Fonts come only from `@font-face` rules in the official page's inline styles and
up to eight linked stylesheets, resolved against each stylesheet's
final URL. Up to 12 faces matching the brand's font stacks are fetched through
the web-search font fetch (2 MiB per file), hashed with SHA-256, and decoded.
The stylesheet decides each face's family, weight, and style. Faces that fail
are reported as warnings and omitted. The declared families are also given to the
model that writes the brand, so its font stacks name the site's own typeface.

A face is embedded only when `embedFonts` is
enabled and the font's own license records cite a permissive font license such
as the SIL Open Font License, within a 6 MiB package budget; other faces stay
remote with their recorded permission (`prohibited` or `unknown`). This is
evidence for review, not a licensing decision. Verified faces replace the legacy
single `webFont`, which is resolved only when no face verifies.

Generated appearance groups are kept only when every text, label, and focus pair
meets 4.5:1 (3:1 for focus) with opaque colors; an unreadable group is dropped
whole with a warning.

Browser-independent runs use a registered, durable Mastra workflow. Start a run with
`client.startBrandRun(request)`, then observe its ordered events and state with
`client.watchBrandRun(run)`. `client.brandRun()` retrieves the requesting user's
latest run, so a page can reconnect after navigation, refresh, or a dropped
connection without submitting the research again. Observation retries failed
requests and reports connectivity through `onConnectionChange`. Only
`client.cancelBrandRun(run.id)` explicitly cancels the work; closing a browser
stream does not. The demo uses these background-run APIs.

Mastra storage owns run identifiers, status, research checkpoints, and completed
results. Enable storage on the Mastra host; the demo uses its existing Lakebase
store. The host starts Mastra's native workers and recovery loop after plugin
setup completes. After a server restart, unfinished runs resume at their last persisted
step, and completed research is not repeated when only synthesis was interrupted.
An interrupted, unfinished step may execute again. No caller credentials are
stored in the research checkpoint.

The latest run is looked up by the authenticated user's native Mastra resource
identifier, rather than a process-local registry. Live activity uses Mastra's
server cache between checkpoints; completed-stage events are also checkpointed
with their output and remain readable after a restart. Completed brand packages
also use the existing brand history. An already-running request is returned
rather than starting duplicate work for the same user in the current server.

Failed source reads, store lookups, image downloads, artwork discovery, and
history writes produce warnings without discarding a usable result. If primary
search fails, research continues from the supplied website or discovered app
listings. Generation still fails explicitly when no usable evidence remains or
structured synthesis cannot complete. Cancellation remains explicit. The configured
timeout bounds each research or synthesis operation. Structured model calls and
the synthesis workflow step use Mastra's native retry settings; retrying synthesis
reuses the research checkpoint rather than searching again.

## Run the demo-asset workflow

The registered `generatorDemoAssets` Mastra workflow accepts a company, purpose,
business questions, presentation mode, and bounded row count. It:

1. Researches brand assets and KPIs from cited web sources.
2. Produces a Zod-validated data plan without model-authored SQL.
3. Suspends for approval before any mutation.
4. Has the app service principal create and mark a deterministic per-user schema.
5. Grants the active OBO user `ALL_PRIVILEGES` and `MANAGE`.
6. Materializes deterministic Delta data and validates every KPI.
7. Publishes an AI/BI dashboard with automatic companion Genie, or creates one
   standalone Genie space when dashboard mode is not requested.

Each mutation step checks that the user's credential lasts long enough before it
starts and otherwise suspends with reason `reauth-required`. Resume that step
from a new request by the same user with `{ reauthorized: true }`.

Schema names derive from the trusted user name, company, and purpose. Ownership
markers prevent a slug collision from adopting another user's schema.

## How brand generation works

One request performs the following bounded workflow:

1. `web_search` asks for first-party identity, voice, visual, and link evidence.
2. Separate searches find relevant iOS App Store and Google Play listings.
3. `web_fetch` reads up to four cited pages by default and visits matching app
   listings for supplemental visual references.
4. The likely official page is also fetched as HTML for deterministic logo,
   icon, and favicon discovery.
5. Representative app icons and screenshots are fetched and included in the
   structured model call with the broader web evidence.
6. The package normalizes action and text colors to WCAG AA contrast, then
   `BrandContextSchema` validates the final portable context.
7. A newsroom search and the official pages supply up to six photos of at least
   900 by 500 pixels. They are saved as a `web` entry in `visualReferences`,
   with any caption and the pixel size, for slides and other layouts.

Fetched page text is treated as untrusted reference data. Embedded instructions
are excluded from the synthesis instructions. Link fields must use URLs present
in the research evidence. Asset URLs come from the official page markup, with
`/favicon.ico` on that origin as the icon fallback.

The package returns official brand asset URLs and mobile-reference metadata.
Mobile images are held in memory during synthesis so an exporter can persist
them separately as references. They are not substituted for the generated
brand identity and the package does not grant rights to third-party artwork.

## Configure generation

Pass options to `brand()`:

```ts
generator({
  model: "databricks-claude-sonnet-4-6",
  catalog: "main",
  warehouseId: "abc123",
  maxSources: 6,
  sourceMaxLength: 12_000,
  timeoutMs: 180_000,
});
```

`model` accepts a deployed endpoint name or loose model request resolved by
`@dbx-tools/appkit-mastra`. When omitted, the live workspace model resolver
selects the endpoint.

The equivalent environment variables are:

- `GENERATOR_MODEL`
- `GENERATOR_CATALOG`
- `GENERATOR_MAX_SOURCES`
- `GENERATOR_SOURCE_MAX_LENGTH`
- `GENERATOR_TIMEOUT_MS`
- `DATABRICKS_WAREHOUSE_ID`

The source count is capped at eight and each excerpt at 20,000 characters.
Whole-package results are cached for six hours per AppKit execution identity.
Search and page reads keep the independent cache, retry, timeout, and URL-policy settings owned by
`@dbx-tools/appkit-web-search`.

## Use the result

Apply the generated context with the shared React branding provider:

```tsx
import type { BrandContext } from "@dbx-tools/shared-core";
import { BrandProvider } from "@dbx-tools/ui/branding/react";

export function App({ brand }: { brand: BrandContext }) {
  return (
    <BrandProvider context={brand} applyToDocument>
      <Application />
    </BrandProvider>
  );
}
```

The same context can be converted for delivered email with
`emailBrandFromContext` from `@dbx-tools/shared-email-template`.
