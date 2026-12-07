# @dbx-tools/shared-presentation

Browser-safe presentation contracts composed from the packaged native engine schemas. Import document, mutation, revision, finding, brand-extension, and artifact schemas from this package in browser and server code. The native document and mutation types remain owned by `@dbx-tools/presentation-engine-schema`.

```ts
import {
  PresentationMutationSchema,
  PresentationRevisionSchema,
} from "@dbx-tools/shared-presentation";

const request = PresentationMutationSchema.parse(input);
const revision = PresentationRevisionSchema.parse(result);
```

Wire objects reject unknown top-level fields. Artifact findings default to an empty list. The document and mutation boundaries support the native slide and object schemas, including text, shapes, images, tables, charts, diagrams, layouts, and speaker notes, while excluding executable HTML, shaders, and remote capture assets. A presentation reference is not a credential: the host must separately resolve and authorize each request.

`parsePresentationBrand` accepts the existing portable `BrandContext`, including a generated package's `.brand`. The optional `extensions.presentation` namespace is versioned; other extension namespaces are preserved. Missing presentation policy uses deterministic core brand defaults. Color bindings reference existing brand tokens, not literal paint values. Presentation brand values must remain inside rendered slides, not host controls.

```ts
import {
  DEFAULT_PRESENTATION_LAYOUT_PACK,
  parsePresentationBrand,
  resolvePresentationBrand,
} from "@dbx-tools/shared-presentation";

const brand = parsePresentationBrand(generatedPackage.brand);
const resolved = resolvePresentationBrand(brand, {
  fonts: [
    { family: "Authorized Sans", exportEligible: true },
    { family: "DM Mono", exportEligible: true },
  ],
});
const components = DEFAULT_PRESENTATION_LAYOUT_PACK.components;
```

## Presentation extension

`extensions.presentation.version` is currently `1`. `canvas` and optional `accentPanel` bind `surface`, `foreground`, and `rule` to existing core color-token names. `chartSequence` references existing color tokens in series order. `logoVariant` selects only the supplied light or dark logo. `fonts.display`, `fonts.body`, and `fonts.code` name authored families; `fonts.substitutions` is the only supported way to choose a different available family.

Resolution retains the authored bindings and base typography separately from resolved paint and font choices. Calling the resolver repeatedly does not mutate content, object identifiers, or layout geometry. Missing fonts, unavailable logo variants, and export-ineligible fonts produce findings instead of silent substitution or fabricated artwork. Host-resolved logo metadata preserves the digest and intrinsic dimensions of the authorized bytes.

## Layouts and quality

`DEFAULT_PRESENTATION_LAYOUT_PACK` contains generic editorial title, accent panel, metric grid, architecture flow, comparison, timeline, and closing definitions. Each component composes the engine's native `layoutSchema`, declares native slots and supported editable elements, and keeps geometry separate from company identity. The same shared export is intended for agent discovery and browser insertion.

`findPresentationQualityIssues()` consumes renderer measurements rather than another document schema. It reports unresolved tokens, unavailable or export-ineligible fonts, text overflow, slide bounds, declared-baseline mismatches, undeclared overlaps, and logos crossing reserved footer rules. Intentional overlap pairs remain explicit.

Brand asset references and fonts remain host-owned. Do not publish proprietary logos, artwork, or fonts in a generic layout pack. A reference being present in `BrandContext` does not establish redistribution or embedding rights.

The shared package does not style application controls. Hosts apply resolved presentation values only inside slide content and previews. Generation workflows, asset publication, and export execution remain incomplete; do not treat these contracts as a complete presentation host.
