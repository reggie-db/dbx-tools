---
id: doc-245
title: improve-portable-brand-application - tasks
type: other
created_date: '2026-12-11T22:46:01Z'
updated_date: '2026-12-11T22:59:07Z'
---
# Tasks

Planning is complete when these artifacts validate. Every checkbox below is implementation or acceptance work; none is implemented by this proposal.

## 1. Extend portable contracts without schema duplication

- [ ] 1.1 Extend the existing shared-core color owner with optional complete light/dark neutral and filled/focus groups. Verify legacy defaults are unchanged and add boundary tests for complete groups, partial groups, invalid colors, strict unknown keys, and light-only configuration.
- [ ] 1.2 Extend existing asset contracts with consumer-needed availability/origin/placement metadata, reusing current variant references and `onPrimary`. Verify old light-only and light/dark inputs remain valid and missing/rejected/generated variants remain distinguishable.
- [ ] 1.3 Extend the existing font descriptor/source constituents and typography owner with bounded face lists, weight/style, source/hash, and embedding-policy evidence. Verify existing remote/embedded `webFont`, MIME/format refinements, array bounds, variable ranges, and explicit face-list precedence without mirrored schemas.
- [ ] 1.4 Extend `BrandChartColorsSchema` with optional categorical, diverging, status and label-on-fill/non-color roles. Verify existing baseline/expected/range inputs and defaults are unchanged, invalid partial roles fail, and brand hues do not imply status.
- [ ] 1.5 Derive touched model identity/palette/typography/link fields from canonical shared schemas in `GeneratedBrandProfileSchema`; verify model-required fields, removed defaults, strictness, remote-only font inputs, and final package parsing agree without copying validators.
- [ ] 1.6 Update shared-core/shared-generator user guidance for compatibility direction, appearance pairing, face precedence and semantic roles; verify examples parse through canonical schemas and run documentation link checks for changed links.

## 2. Preserve artwork evidence through generation and storage

- [ ] 2.1 Extend existing candidate discovery/classification to preserve kind, observed usage/background, source association and verification state. Add tests proving same-site social cards/screenshots do not displace verified logos/icons and official CDN evidence does not bypass fetch policy.
- [ ] 2.2 Extend the current visual selector and assembly order to prefer verified discovered assets over generated artwork; verify ordinary researched-identity runs do not invoke generation to fill missing variants and explicitly authorized generated output records its origin.
- [ ] 2.3 Preserve intentional asset backing during normal image normalization and honor verified direct/backed placement. Verify resizing/re-encoding does not silently remove backing, recolor artwork or invent a dark variant; keep alterations behind explicit repair.
- [ ] 2.4 Extend existing package/visual-reference evidence and durable snapshot projections through canonical schema composition. Verify research-to-package and native checkpoint round trips retain asset kind, source/background evidence, dimensions where relevant, and missing-variant outcomes without a second store.
- [ ] 2.5 Preserve untouched variants and provenance in existing repair, save/edit/history and resume paths. Add regression tests for dark/on-primary metadata loss, failed selection, repair origin, and resumed generation retaining the same selected asset evidence.
- [ ] 2.6 Update the generator README's asset-selection and fallback limits; verify documented output against the generated-package tests and remove customer-derived content only in fixtures/examples touched by this work.

## 3. Apply appearance pairs and assets through the existing UI bridge

- [ ] 3.1 Extend `brandCssVariables`, optional-value cleanup and `brand-bridge.css` to apply complete appearance pairs through native AppKit tokens. Verify explicit light/dark, system preference, a missing appearance, and switching to a legacy context without stale variables.
- [ ] 3.2 Consume paired filled-role foregrounds and focus values in the existing bridge without copying control styles or density policy. Add computed-style assertions for body/muted text, cards/popovers, inputs, separators, primary/hover states, labels on fills and keyboard focus.
- [ ] 3.3 Extend the existing `BrandIcon`/`BrandLogo` placement path to honor direct/backed evidence and missing variants without modifying image pixels. Verify safe fallback is identified, legacy selection remains available, and no fabricated variant is reported.
- [ ] 3.4 Update existing picker/preview surfaces to display and preserve the relevant appearance/asset fields. Verify edits do not discard metadata and previews use actual appearance/backing pairs rather than page-background assumptions.
- [ ] 3.5 Document the supported UI bridge and fallback behavior in its existing user guide; verify examples use published branding imports and changed links resolve.

## 4. Verify and embed multiple sourced font faces

- [ ] 4.1 Inspect the registry-resolved `fontkit` package's exact public exports, types, source and license, then declare the generator-only parser through the Projen owner. Verify direct public-API decoding of genuine supported fixture fonts, with no handwritten decoder, wrapper or browser/shared-core dependency.
- [ ] 4.2 Extend existing font discovery to bounded stylesheet/`@font-face` evidence and relative source URLs. Verify candidate family/weight/style come from verified sources, redirect/final URLs are retained, and unevidenced model URLs are not fetched.
- [ ] 4.3 Use the existing web-search fetch owner for font downloads and canonical schema constituents for published metadata; validate decoded family/face metadata and native SHA-256 hashes. Add tests for signature-valid corrupt bytes, mismatched family/weight/style, policy-rejected redirects, cancellation and unavailable sources.
- [ ] 4.4 Extend existing opt-in embedding policy with positive permission evidence and bounded per-file/count/aggregate limits. Verify default-off, unknown/denied license, remote-only faces, permitted embeds and over-budget faces produce truthful output with fallback stacks.
- [ ] 4.5 Preserve face/source/hash/license decisions through existing native checkpoints and package/history/export projections. Verify interrupted/resumed generation yields the same evidence and bytes without duplicating descriptors or introducing another font store.
- [ ] 4.6 Update generator configuration and font-policy documentation, including selected bounds and the distinction between fetchability and permission; verify generated manifest/config schemas and examples match the owning options.

## 5. Load faces and consume chart roles in existing consumers

- [ ] 5.1 Extend the current `BrandProvider` loader to handle both legacy single-font and canonical face-list input, verify integrity, supply weight/style descriptors, await load outcomes and clean up owned faces. Verify no duplicate registration, stale-load race, fallback-only success or leak on replacement/unmount using deterministic controls.
- [ ] 5.2 Extend existing Mastra chart palette/theme projections for explicit categorical/diverging/status roles and label-on-fill/non-color encodings. Verify legacy order, native fallback, live appearance changes, readable inside labels and stable category distinctions without deriving success/failure from brand hues.
- [ ] 5.3 Add consumer documentation for multi-face loading, failures and supported chart-role mappings; verify examples exercise existing UI/chart owners and do not introduce presentation geometry or new renderer contracts.

## 6. Close the existing CLI generation/export path

- [ ] 6.1 Forward the existing font-fetch capability and opt-in embedding policy through `dbx brand`, deriving shared option validators rather than copying them. Verify default-off and explicitly enabled CLI calls reach the real generator with the intended policy.
- [ ] 6.2 Extend the current writer/showcase to preserve the richer package and display both appearances and actual fonts, using existing output files. Verify exported YAML/package JSON round-trip canonical schemas and the showcase does not claim unavailable variants or loaded faces.
- [ ] 6.3 Generate CLI help/reference from the changed options owner and update runnable brand-export guidance. Verify help/defaults match runtime forwarding and documentation links resolve.

## 7. Validate the real generated package end to end

- [ ] 7.1 Build neutral source fixtures with genuine redistributable font faces/license evidence, verified light/dark marks, an intentionally missing variant, a social card and intentional icon backing. Verify fixture licenses, font decodability and absence of customer/source-material/sales content in generated descriptions/examples.
- [ ] 7.2 Run the actual research/synthesis/selection/font/package orchestration through controlled source/transport boundaries, then export with `writeBrandPackage` for embedding off/on. Verify bytes, hashes, face descriptors, variant states and source associations in the real files; do not inject or manually assemble a completed package.
- [ ] 7.3 Exercise native durable research checkpoint/resume with the same source fixture and export the completed result. Verify saved evidence and actual assets/fonts survive interruption and replay rather than testing only a prebuilt package.
- [ ] 7.4 Inspect pending work before live validation and coordinate the existing runtime/browser with its owner; do not restart services. Load the exported package unmodified through the real provider/bridge and verify explicit/system light/dark computed styles, readable filled labels, focus, separators, asset placement and chart non-color encodings.
- [ ] 7.5 Verify each exported face is genuinely loaded at the declared weight/style using native font-load status and measured rendering, with no decode errors or fallback-only false positives. Exercise missing/corrupt/denied faces and replacement by a legacy context; keep unverified runtime gates explicitly open if the required runtime is unavailable.
- [ ] 7.6 After focused owner tests, coordinate one broader validation window with other agents. Typecheck changed source and tests, regenerate owned artifacts once as required, run focused formatting and documentation checks, and record unrelated failures without changing others' work.
- [ ] 7.7 Deliver an evidence summary separating implemented behavior, generated-artifact inspection, live browser/font results, remaining proposals/limits and user acceptance. Verify no release, deployment or unauthorized service restart occurred.

## Workflow follow-up

- Present implementation evidence for review before archiving.
- Release, deployment and service restart require separate authorization.
