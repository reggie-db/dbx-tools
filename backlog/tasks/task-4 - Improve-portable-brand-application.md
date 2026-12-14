---
id: TASK-4
title: Improve portable brand application
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-11T22:46:27Z'
updated_date: '2026-12-12T08:51:58Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/work/changes/improve-portable-brand-application/doc-241
    - improve-portable-brand-application-design.md
type: enhancement
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Extend the existing portable brand package so generated identity assets, font faces, appearance colors, and chart semantics can be verified and applied consistently. Preserve version-1 package compatibility and use the existing shared schemas, generator, BrandProvider, AppKit bridge, chart projections, and CLI export owners.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Existing version-1 brand packages retain their parsing and rendering behavior, and extended contracts validate complete appearance pairs, asset evidence, font faces, and chart roles.
- [ ] #2 The real generator preserves verified artwork and font provenance, integrity, availability, permission decisions, and bounded opt-in embedding through repair, checkpoint/resume, storage, and export.
- [ ] #3 The existing branding provider and AppKit bridge correctly apply light, dark, system, and legacy inputs without stale colors or fabricated asset variants.
- [ ] #4 Declared font faces load at their verified weight and style, and replacement, cancellation, unavailable fonts, and provider cleanup preserve correct fallback behavior.
- [ ] #5 Existing chart consumers use the declared categorical, diverging, status, label-on-fill, and non-color semantics with readable appearance-aware output.
- [ ] #6 The existing CLI forwards generation and embedding policy and exports packages that round-trip through the canonical schemas and display their actual assets and fonts.
- [ ] #7 Focused contract, generator, provider, chart, and CLI checks plus a real generated-package browser/font acceptance run record evidence and any remaining limits.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Contracts (packages/js/shared/core/src/brand-utils.ts): add optional complete light/dark appearance groups, asset availability/provenance evidence, bounded typography face list, and categorical/diverging/status/label-on-fill/non-color chart roles; keep schemaVersion 1 and legacy parsing; derive GeneratedBrandProfileSchema from them. Add legacy-parse and strictness tests first.
2. Generator (node/appkit-generator assets.ts, research.ts, generate.ts, images.ts; shared/generator brand.ts, workflow.ts): rank declared logos/icons over social images, retain candidate role/source/availability through checkpoint, repair and export; stop generating or copying artwork to fill missing variants; add font stylesheet/@font-face resolution with SHA-256, permission evidence and bounded opt-in embedding. fontkit is a proposed dependency; inspect its exports and declare it through Projen before use.
3. UI (ui/appkit branding/browser.ts, brand-bridge.css, react/brand.tsx): apply paired appearance tokens for light/dark/system/legacy with cleanup; per-face FontFace loading with verification, replacement and unmount cleanup; honor onPrimary in image components.
4. Charts (node/appkit-mastra chart.ts, ui/mastra support/chart-theme.ts, chart-option.ts): consume the new roles with appearance-aware readable output.
5. CLI (cli/dbx-tools/src/brand): forward font fetch and embedding policy; export round-trips through canonical schemas; showcase displays actual assets and faces.
6. Verify: focused contract, generator, provider, chart and CLI tests; real generateBrandPackage plus writeBrandPackage acceptance with redistributable fixture fonts and a browser FontFace check; regenerate owned barrels and docs via Projen once. Check the work queue and coordinate the shared browser before live validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
At the user's request, the imported step-by-step work was condensed to outcome-based criteria. Original checklists, decisions, and evidence remain in archived supporting material.

Triage 2026-12-12: no implementation of the extended contracts exists. brand-utils.ts has only the legacy palette, single webFont and light/dark/onPrimary assets. The CLI brand directory does not forward embedFonts. Classified as active work and planned from the archived design doc (doc-241). No blocker; the fontkit dependency still needs exact-API inspection at implementation time.
<!-- SECTION:NOTES:END -->
