---
id: TASK-4
title: Improve portable brand application
status: Ready
assignee: []
created_date: '2026-12-11T22:46:27Z'
updated_date: '2026-12-11T22:55:23Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
At the user's request, the imported step-by-step work was condensed to outcome-based criteria. Original checklists, decisions, and evidence remain in archived supporting material.
<!-- SECTION:NOTES:END -->
