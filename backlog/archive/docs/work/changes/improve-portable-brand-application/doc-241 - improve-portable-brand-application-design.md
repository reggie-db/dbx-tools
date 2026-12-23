---
id: doc-241
title: improve-portable-brand-application - design
type: other
created_date: '2026-12-11T22:45:58Z'
updated_date: '2026-12-23T18:08:43Z'
---
> Imported supporting material for [TASK-4](../../../../../archive/tasks/task-4%20-%20Improve-portable-brand-application.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation. This is planning only; the observations below describe inspected source, not newly implemented behavior.

The inspected workspace packages are version `0.11.52`. Relevant owners and gaps:

| Owner                                                               | Existing behavior                                                                                                                                                                                | Observed gap                                                                                                                                                                                           |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `shared/core/src/brand-utils.ts`                                    | Strict version-1 context; light/dark artwork and `onPrimary`; sans/mono/display stacks; body/title/caption metrics; density; baseline/expected/range chart colors; remote or embedded `webFont`. | One legacy color palette and one unqualified font asset; no appearance pairs, asset availability evidence, or explicit categorical/diverging/status roles.                                             |
| `ui/appkit/src/branding/browser.ts` and `brand-bridge.css`          | Applies identity/font tokens, clears omitted optional values, preserves native AppKit neutrals, and adapts primary colors in dark mode.                                                          | It cannot safely apply branded neutrals from one palette. Primary labels assume the brand background is readable.                                                                                      |
| `ui/appkit/src/branding/react/brand.tsx`                            | Loads one `FontFace`; artwork supports dark-to-light fallback.                                                                                                                                   | No per-face descriptors or load verification; image components do not consume `onPrimary`.                                                                                                             |
| `node/appkit-generator/src/assets.ts`, `research.ts`, `generate.ts` | Official-page/mobile discovery, visual classification, icon comparison, provenance, image normalization, font URL recovery and optional embedding.                                               | Social images can become logo/icon candidates; final export drops candidate role and source associations. Generated artwork precedes verified selection. Discovered variants are currently light-only. |
| `shared/generator/src/brand.ts` and generator `workflow.ts`         | Package-level web provenance, visual references, saved history, and native research checkpoints.                                                                                                 | Per-asset placement decisions and missing variants are not retained end to end.                                                                                                                        |
| `cli/dbx-tools/src/brand/{run,export,showcase}.ts`                  | Existing filesystem writer emits YAML, package JSON, references, and a showcase.                                                                                                                 | CLI does not forward font fetching/embedding; showcase uses light artwork and family strings rather than loaded faces.                                                                                 |

`GeneratedBrandProfileSchema` already derives typography/voice from shared schemas, but redeclares palette and identity/link fields. Extend that derivation when touching those fields rather than adding another model-only brand definition.

Installed AppKit UI `0.106.0` already owns paired background/card/popover/muted/accent/primary/sidebar tokens, focus/input/border tokens, and chart cycles. Installed Zod `4.6.7` supports schema composition and `safeExtend`. Existing tests verify schema defaults, CSS text, mocked root properties, and generation orchestration; current font-generation tests use signature-like filler bytes rather than loadable fonts.

The existing presentation-integration spec includes historical process/proxy constraints that differ from current `AGENTS.md` and slides implementation. This change does not reconcile those unrelated requirements. Its presentation boundary is unchanged: dbx-slides owns presentation structure and rendering.

## Goals / Non-Goals

**Goals**

- Add only the missing portable information and consume it through existing application and generation paths.
- Keep each serialized field and validator under one owner, with evidence traceable from discovery to exported package.
- Make appearance changes, missing variants, and font-load outcomes observable in acceptance tests.

**Non-Goals**

- No replacement brand package, schema-version migration, parallel font loader, asset selector, exporter, store, or renderer.
- No shared component dimensions or product interaction-state catalog. Preserve existing density compatibility without expanding it.
- No slide coordinates, title/background shapes, slide geometry, presentation themes, templates, or mutations.
- No automatic artwork generation, font redistribution authorization, release, deployment, or service restart.

## Decisions

### 1. Extend the canonical schemas instead of introducing a second contract surface

`BrandContextSchema` remains the portable contract. Add optional fields to its existing color, asset, chart, and typography owners. New nested schemas are permitted only as reusable constituents of those owners; they must not reproduce an existing context, font, asset, palette, or package shape.

| Data                                                                | Canonical declaration                              | Consumer composition                                                                                                                                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity, semantic colors, asset placement/availability, font faces | `shared/core/src/brand-utils.ts`                   | UI, model synthesis, CLI and checkpoint schemas import or derive from it.                                                                                                                          |
| Research citations, visual-reference evidence, selection decisions  | Existing `shared/generator/src/brand.ts` contracts | Research/checkpoint/export derive their serialized fields; runtime byte buffers and callbacks remain in-process types.                                                                             |
| Model output                                                        | Existing `GeneratedBrandProfileSchema`             | Pick canonical fields, remove defaults only where the model must provide evidence, and restrict to remote font inputs. Never accept model-authored hashes or embedding permission as verification. |
| Native durable research                                             | Existing `BrandResearchSnapshotSchema`             | Extend existing source/image schemas and encode runtime bytes at this boundary. Do not copy field lists into a second checkpoint.                                                                  |
| CLI options and filesystem output                                   | Existing brand options and writer                  | Derive common request/policy fields; preserve actual CLI coercions and defaults.                                                                                                                   |

Before composition, verify `.strict()`, `.prefault()`, defaults, refinements, transforms, and input/output types. Use the existing font descriptors and remote/embedded branches directly; preserve embedded MIME/format refinements with the installed composition API. Export a missing canonical constituent through generation rather than reconstructing it in a consumer.

Keep `schemaVersion: "1"` and the old default object unchanged. Compatibility means the new parser accepts old packages; old strict parsers are not promised to accept new optional fields. Do not add deprecated aliases. New generator output uses one representation per value; existing single-font input is a supported legacy form.

**Alternative rejected:** a new portable brand schema or a complete rewrite. Inspection found missing fields and lossy projection paths, not a missing owner.

### 2. Add optional complete appearance groups and map native AppKit tokens

Extend `colors` with optional typed light/dark appearance groups. Each supplied appearance has a complete neutral set: page and secondary-surface fills, their normal/muted foregrounds, and separators. Optional primary and selection/accent filled roles each require their foreground; primary hover requires its corresponding readable content pairing. Include explicit focus color for an appearance rather than assuming primary is visible everywhere.

Keep legacy `primary`, `primaryHover`, `accent`, `background`, `surface`, `foreground`, `muted`, and `border` unchanged. The new groups contain the information those fields cannot express; they are not an alias palette with independent defaults. Require complete groups at parse time. Omitted groups stay absent.

Extend `brandCssVariables` and its existing cleanup inventory. Presence flags scope complete groups in `brand-bridge.css`; class-pinned `.light`/`.dark` and system preference follow AppKit's existing precedence. A missing dark group retains the legacy dark bridge and native dark neutrals, even if a light group exists. Do not use light overrides as dark fallbacks.

Map page pairs to native background tokens, secondary pairs to card/popover tokens where they share the declared semantic surface, muted values to the corresponding muted surface, separators to border/input tokens, and filled/focus roles to their native pairs. Do not override a native surface independently of its content colors. Apply pair-specific CSS variables rather than duplicating component styles.

The generator validates proposed text/fill and focus/background contrast. Acceptance uses at least 4.5:1 for normal text and 3:1 for large text and focus/control distinctions. Resolve translucent hex colors against their declared backdrop before checking; reject unresolved pairings rather than treating alpha as opaque. Do not recolor identity artwork to satisfy these checks.

Update the existing preview and relevant picker fields to show actual appearance/placement and missing state, without adding a separate settings system. Product UI owns control geometry, hover/disabled composition, focus treatment and density.

**Alternative rejected:** remap legacy neutral values globally. The current bridge deliberately avoids this because it breaks dark mode.

### 3. Preserve asset kind, source evidence, and missing state through the existing selector

Extend existing discovery candidates with kind, intended slot/use, original and final asset location, source page, observed appearance/background, and verification outcome. Use existing source and visual-image contracts for overlapping fields. Portable asset entries retain consumer-needed availability and placement information; package research evidence records the selection rationale once and references the corresponding asset/variant.

Rank declared logos/icons and observed usage ahead of social metadata. A same-origin URL alone does not prove a mark is a logo. Retain social cards/screenshots as research references, not candidate logos without direct usage evidence. An official CDN is usable only with source-page linkage and the existing fetch policy; do not broaden network permissions.

Change the existing assembly order to prefer verified supplied/discovered assets and the existing visual selector. Ordinary researched-identity generation must not invoke image generation to fill a missing official variant. Existing explicit repair/generation operations remain separately authorized and record generated/repaired origin. A fictional-identity generation brief can authorize new artwork, but that output cannot claim official provenance.

Record whether each variant was verified, absent, rejected, or generated/repaired. Do not populate `dark` by copying the light URL and claiming discovery. Legacy contexts without availability metadata keep their current light fallback. New metadata identifies a fallback as such; an unsafe fallback uses verified backing or a neutral identity placeholder rather than recolored artwork.

Preserve intentional logo/icon backing. Separate resizing/re-encoding from changes to mark pixels or backing in `images.ts`; the latter require the explicit repair path and retained origin. Repair must preserve untouched variants and evidence. Keep this information through native checkpoints, save/edit/history, repair, resume, and CLI export.

**Alternative rejected:** add another selector or repair every absent variant automatically. The visual classifier already owns selection, and automatic alteration would obscure what the sources actually provided.

### 4. Extend the existing font descriptors and resolve verified faces once

Extend `BrandTypographySchema` with an optional bounded face list, using the existing font descriptor and remote/embedded source validators as its constituents. Each new face has family, numeric weight or verified variable-weight range, style, format, verified source/final location, SHA-256, and embedding-policy evidence. Keep existing typography stacks and semantic metrics. Do not introduce a second font-source union.

When a face list is present, it is authoritative. When absent, `webFont` follows its existing path. The provider uses one loading implementation for both input forms and does not double-register a face. New output does not duplicate its first face in `webFont`.

Extend the existing resolver to inspect bounded linked stylesheets and `@font-face` declarations, including relative `src` URLs. Resolve each location against the fetched stylesheet's final URL. Reuse web-search fetch policy, redirects, retries, cancellation and size limits; never fetch an unevidenced model suggestion solely because it is first-party.

Compute hashes from fetched bytes with native cryptographic APIs. Retain original source locations after embedding. Verify family and face metadata against the actual font as well as source declarations; a filename extension or four-byte signature is insufficient.

No font decoder was found in the inspected dependencies. Plan one generator-only parser dependency, `fontkit`, rather than a repository-owned decoder: its published `create(buffer)` and metadata/variation APIs cover the existing font formats. Corporate registry metadata and the publisher's README were inspected on December 9, 2026 with `bun pm view fontkit`; the registry returned version `3.0.0`. This is a proposed dependency, not an installed or validated integration. At apply time inspect that exact package's exports, types and source before declaring it through Projen. Use its public API directly for bounded parsing/metadata validation; do not wrap its parser or subset/rewrite fonts.

Keep `embedFonts` default false. Explicit enablement and positive redistribution/embedding evidence are both required; technical fetchability is insufficient. Unknown or prohibited permission means no embedding, with reason and usable stack fallback retained. Remote loading also respects verified source policy. Enforce per-file, face-count, and aggregate budgets in the existing resolver; document the selected bounds in the owning schema/config descriptions.

Extend `BrandProvider` to register each allowed face with its descriptors, verify integrity before registration, await native font loading, and remove owned faces on replacement/unmount. Treat decode/load failure as fallback, not success. Do not add a second global font registry or dependency to browser/shared-core packages.

**Alternatives rejected:** retaining a single `webFont` for all weights; embedding every fetchable URL; handwritten font parsing. These respectively lose face identity, bypass permission, and duplicate an external capability.

### 5. Extend chart roles without building another chart system

Extend `BrandChartColorsSchema` in place. Preserve its three existing required colors and legacy order. Add bounded categorical entries, a diverging negative/neutral/positive group, and explicitly named status roles. Reuse one fill/foreground constituent for label-on-fill roles and typed non-color hints such as dash/marker/pattern. Hints describe identity-independent encodings; they contain no chart geometry or renderer options.

Native AppKit already supplies categorical/diverging cycles and status semantics. Preserve those defaults when new roles are omitted; do not clone its token catalog into shared branding or map primary/accent automatically to success/error.

The existing Mastra chart path also consumes brand colors: `node/appkit-mastra/src/chart.ts` derives a series cycle, while `ui/mastra/src/support/chart-theme.ts` and `chart-option.ts` resolve live chrome for ECharts. Narrowly extend these existing projections for explicit roles, label-on-fill values and non-color encodings. Preserve axis/grid contrast and native renderer behavior. Do not create a new chart renderer or silently reinterpret sign as business success/failure.

**Alternative rejected:** putting every brand hue into one longer series cycle. That loses the distinction between category, direction and operational status.

### 6. Exercise the generated artifact, not a parallel fixture

Use the real `generateBrandPackage` research/selection/font/package path and existing CLI `writeBrandPackage`. Controlled search, synthesis, HTTPS source and fetch boundaries make correctness deterministic; they must not bypass selection or inject a completed package.

The fictional/dbx-tools source contains verified light/dark marks, an intentionally missing variant, a same-site social card, intentional icon backing, relative stylesheet font references, multiple genuine loadable faces, and explicit redistribution evidence. Use redistributable fixtures with checked-in license evidence; do not download customer fonts or repurpose customer material.

Export both embedding-disabled and enabled cases. Reparse `brand.yaml` and the package content inside the existing JSON export envelope, without adding a second package schema for its timestamp/prompt metadata. Decode actual image/font data URLs, compare bytes and hashes, inspect source/slot associations, and carry the same package through checkpoint round-trip/resume.

Close the CLI gap by forwarding its existing font-fetch owner and an opt-in option derived from generator policy. Reuse the writer and showcase; add both-appearance and actual font support there rather than another export renderer. Generate CLI option documentation from its owner.

Load that exported package unmodified into the existing provider/bridge. Test explicit and system appearances, transitions to legacy contexts, page/card/muted text, filled controls, focus, separators, artwork fallback/backing, chart labels and non-color marks. Await real `FontFace.load` and `document.fonts` state for each declared weight/style, and verify a measured render uses the expected face; a family string or `document.fonts.check` alone can pass while fallback is used.

Browser verification is an apply-phase acceptance gate. Inspect the work queue before live validation and coordinate the shared browser/server with its owner; no service start/restart is authorized here. If the required runtime is unavailable, report the exact unverified gate rather than claiming completion.

## Risks / Trade-offs

- Additive fields are rejected by old strict readers → retain old input support, upgrade in-repo callers together, and state that forward compatibility is not guaranteed.
- Stronger selection produces fewer apparent variants → preserve missing/rejected evidence and safe fallback instead of inventing source assets.
- Embedded fonts increase package/checkpoint size → retain opt-in, bound face counts/aggregate bytes, and keep compact discovery byte-free.
- Source licensing may be ambiguous → default to no embedding and preserve the decision; policy metadata is evidence, not a legal determination.
- Parser acceptance does not prove browser acceptance → require actual browser decode/loading of exported bytes as a separate gate.
- Native chart consumers may support only some non-color hints → use supported encodings or direct labels and document unsupported mappings rather than inventing renderer extensions.
- Concurrent work may change unrelated tests or generated files → preserve the baseline, coordinate broad checks, and report unrelated failures without modifying them.

## Migration Plan

1. Implement additive shared constituents and legacy parse/strictness tests first.
2. Update existing model/checkpoint/package projections, generator selection/font resolution, UI application, and CLI forwarding in the same lockstep change.
3. Regenerate owned barrels, schema/manifests, and CLI documentation once from source owners as required. Do not hand-edit generated files.
4. Run focused tests and real generated-artifact acceptance before requesting any broader validation window.
5. Keep existing packages readable without a bulk data rewrite. Rolling back optional-field support may require re-exporting packages without those fields; never overwrite saved evidence as a rollback shortcut.
6. Release, deployment, service restarts, and user acceptance remain separate authorizations or reported states.
