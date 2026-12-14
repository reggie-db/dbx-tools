---
id: TASK-4
title: Improve portable brand application
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-11T22:46:27Z'
updated_date: '2026-12-12T11:07:16Z'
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
- [x] #1 Existing version-1 brand packages retain their parsing and rendering behavior, and extended contracts validate complete appearance pairs, asset evidence, font faces, and chart roles.
- [x] #2 The real generator preserves verified artwork and font provenance, integrity, availability, permission decisions, and bounded opt-in embedding through repair, checkpoint/resume, storage, and export.
- [x] #3 The existing branding provider and AppKit bridge correctly apply light, dark, system, and legacy inputs without stale colors or fabricated asset variants.
- [x] #4 Declared font faces load at their verified weight and style, and replacement, cancellation, unavailable fonts, and provider cleanup preserve correct fallback behavior.
- [x] #5 Existing chart consumers use the declared categorical, diverging, status, label-on-fill, and non-color semantics with readable appearance-aware output.
- [x] #6 The existing CLI forwards generation and embedding policy and exports packages that round-trip through the canonical schemas and display their actual assets and fonts.
- [x] #7 Focused contract, generator, provider, chart, and CLI checks plus a real generated-package browser/font acceptance run record evidence and any remaining limits.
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

Checkpoint 9fa6a8816 (feature/task-4-improve-portable-brand-application): contracts (appearance groups, asset availability, font faces, chart roles) with legacy-parse/strictness tests; AppKit bridge appearance mapping + presence flags + cleanup; per-face FontFace loader with SHA-256 verification, descriptors, abort/release; BrandIcon/BrandLogo placement and dark-fallback evidence; picker drops stale availability on hand edits; Mastra chart categorical/diverging roles with label-on-fill and marker/line/decal encodings; generator records verified/placeholder/generated/repaired origin, prefers verified artwork over image generation, validates appearance contrast; dbx brand forwards fetchFont and --embed-fonts; showcase renders declared faces, both appearances and actual dark variants. Focused tests pass (shared-core, ui-appkit branding, appkit-mastra chart, appkit-generator 85, CLI brand).

Commits 7ca87befd, 8c4852361, 70a92a854, 572c63c71: fontkit 3.0.0 (MIT; exports inspected: create(), familyName, getName, variationAxes, OS/2 usWeightClass/fsSelection/fsType) and @fontsource/dm-sans 5.3.0 (OFL-1.1 fixture) declared through projenrc catalog + appkit-generator deps; local fontkit.d.ts types the used surface. New generator fonts.ts resolves @font-face from official inline styles and up to 4 first-party stylesheets (relative src against final URL), fetches via web-search fetchFont (2 MiB/file, 12 faces), SHA-256, decodes and checks family/weight/style, records permission from font license records/fsType, embeds only with embedFonts + permitted within 6 MiB; faces replace legacy webFont. Legacy webFont embed now decodes and requires permitted license instead of a 4-byte signature. Social og:image/twitter:image no longer become logo/icon candidates. Chart plans gain explicit per-series status that selects brand status roles. Workflow recovery test proves availability + stylesheet markup survive a serialized checkpoint; history save/edit keeps availability and faces.

Acceptance run (headless Chrome 'Google Chrome' --headless=new, isolated profile, no shared browser/server touched): real synthesizeBrandPackage (checkpoint/resume path) with controlled stylesheet/font transport, exported by CLI writeBrandPackage with embedding off and on. Both exports: brand.yaml equals brand-package.json brand after canonical parse; 3 faces (DM Sans 400 normal, 700 normal, 700 italic) with bytes and SHA-256 matching sources; off=remote URLs, on=embedded data URLs with source retained; permission permitted (https://scripts.sil.org/OFL); webFont absent; icon/logo availability placeholder/absent; showcase shows 3 @font-face rules and 'No dark icon/logo variant (absent)'. Browser, exported package unmodified: system light -> page #FFFFFF/#102A43, .light pinned under system dark -> light, .dark and system dark -> #0B1620/#F2F5F8, card #132331, ring #7FB2EE, primary #7FB2EE with label #0B1620, chart-grid follows appearance; switching to legacy default context clears data-brand-light/dark and restores native dark neutrals. Fonts: all 3 faces 'loaded' in document.fonts; measured widths with a page-unique family 669/701/705 px vs 722 px fallback (each face distinct), back to 722 after release; remote faces from unreachable host and tampered SHA-256 fail and keep fallback; real BrandProvider reports loaded x3, removes all faces on replacement by the legacy context and on unmount; BrandIcon reports data-brand-dark-fallback.

Focused validation: shared-core, shared-generator, email-template, email brand, ui-appkit (all), ui-mastra + appkit-mastra bun lanes (720 pass), appkit-generator (91 pass), CLI brand, core brand-files; projen repository/shared-core/boundary policy tests, workspace dependency policy, docs:check-source, docs:link-check, python-node-bindings:check, python-node-runtime:check, bun-lockfile --check, version:check, focused eslint/prettier/tsc on changed packages all pass. Running vitest-owned appkit-mastra files under bun fails by design (not in the bun lane).

Remaining limits: chart role styling is verified at the ECharts option level, not by pixel inspection of rendered marks; the demo Brand page preview was not extended to display appearance groups; variable-weight face ranges are parsed and validated but no variable fixture was decoded; generated appearance groups are only kept when the synthesis model proposes complete readable groups (chart roles are not model-generated).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Extended the canonical shared-core brand schema (version 1 unchanged) with complete light/dark appearance pairs, per-variant asset availability, verified font faces (weight/style, SHA-256, embedding permission), and categorical/diverging/status chart roles with label-on-fill and non-color encodings. The AppKit bridge maps complete groups onto native tokens with AppKit precedence and clears them for legacy input; BrandProvider loads each face from verified bytes with descriptors and removes owned faces on replacement or unmount; artwork components honor backed placement and report dark fallbacks. The generator records verified/placeholder/generated/repaired origin, prefers verified artwork over image generation, excludes social cards, validates appearance contrast, and resolves stylesheet font faces with fontkit verification and opt-in, license-evidenced, bounded embedding (legacy webFont embedding now also requires decoded, permitted bytes). Mastra charts consume the roles; dbx brand forwards font fetching and --embed-fonts and its showcase displays actual faces, both appearances, and missing variants. Verified by focused package tests and a headless Chrome acceptance run of real exported packages (computed tokens, FontFace load state, measured rendering, cleanup). Limits: chart marks verified at option level only; demo preview not extended; no variable-font fixture decoded.
<!-- SECTION:FINAL_SUMMARY:END -->
