---
id: doc-242
title: improve-portable-brand-application - proposal
type: other
created_date: '2026-12-11T22:45:59Z'
updated_date: '2026-12-11T22:59:06Z'
---
# Proposal

## Why

The portable brand context supports theme-aware artwork, semantic typography and chart colors, and opt-in embedded fonts, but it does not yet carry complete appearance-specific color pairs or enough evidence to distinguish every selected asset and font face from a plausible but incorrect substitute. A generated package must preserve what was actually verified and remain usable in light and dark application surfaces.

## What Changes

- Extend the existing shared brand schemas with optional light/dark surface, foreground, and separator pairings; additional chart roles and readable label-on-fill information; and multiple verified font faces where supported. Preserve parsing and rendering of existing version-1 packages.
- Apply complete appearance pairs through the existing `@dbx-tools/ui/branding` provider and AppKit CSS bridge, including filled controls, focus, muted text, and labels, without moving product-control density into shared identity.
- Make generator artwork selection distinguish logos and icons from social imagery, retain evidence for intended use and background, and represent a missing variant rather than fabricating or recoloring it.
- Extend verified font discovery and optional embedding to the faces, weights, and styles that are actually sourced, with asset location, integrity, and license/embedding decisions retained in the generated package.
- Test the actual generator-to-package-to-UI path with neutral fixtures, including asset bytes, font loading, and both appearances. No release, deployment, or service restart is part of this change.

## Capabilities

### New Capabilities

- `portable-brand-context`: Version-compatible portable identity, appearance, asset, typography, and chart semantics applied by UI consumers.
- `brand-package-generation`: Evidence-backed selection and validation of artwork and fonts in generated portable brand packages.

### Modified Capabilities

None. The existing presentation-integration capability concerns the separate native slides service; its theme structure and rendering remain with that owner.

## Impact

- Extend `BrandContextSchema` and related contracts in `packages/js/shared/core/src/brand-utils.ts`, composing rather than duplicating existing fields and defaults.
- Extend the existing package/provenance boundary in `@dbx-tools/shared-generator` only where generation evidence must cross the serialized boundary; keep research and selection in `@dbx-tools/appkit-generator`.
- Extend `@dbx-tools/ui/branding` provider, asset selection, CSS bridge, and font loading. Product UI owns control styling and density.
- Update the existing CLI exporter/showcase path and existing Mastra chart projections where needed; do not introduce new writers or renderers. A generator-only font parser dependency is proposed because no installed decoder was found; it is not needed by shared-core or browser consumers.
- Add focused contract, generator, and UI tests and a real generated-package acceptance path. Do not create a new brand package, presentation template/coordinate registry, or renderer.
