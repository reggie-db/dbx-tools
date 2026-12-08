# Presentation engine distribution

The `vendor/turboslide-engine` workspace packages are browser and schema library
artifacts built from Turboslide commit
`61a3e1e6a647ea64f769be2d3fee4210da52fed6`. The source repository is recorded
in `vendor/turboslide-engine/source.json`. The build archives the pinned commit,
installs through the configured Bun registry, and bundles selected native
entrypoints. It does not use uncommitted source changes.

The two artifacts deliberately have different consumers:

| Artifact                      | Consumer              | Contents                                                                     |
| ----------------------------- | --------------------- | ---------------------------------------------------------------------------- |
| `presentation-engine-schema`  | shared, Node, browser | Native deck, mutation, reducer, and validation entrypoints with declarations |
| `presentation-engine-browser` | UI only               | Native slide render and editor primitives                                    |

The native CLI, export runtime, resources, contracts, and public skills are
independently released by dbx-slides `v2026.12.8-dbx.1` from revision
`a8639425e56e0b40bfed92d4ffe9a1b80715409a`. `@dbx-tools/presentation`
resolves the matching platform archive lazily through `@dbx-tools/core`
package-mode executable installation rather than publishing another server
bundle. Do not import Studio, Chrome, local stores, rooms, account handling, or
upstream CLI modules into shared or UI packages. The browser artifact currently
includes `@paper-design/shaders` because the upstream editor imports its
material mount; shader documents remain outside the supported embedded
presentation subset.

Native theme and web-font assets ship inside the independent release and remain
outside the browser/shared dependency graphs. The demo reads the current native saved-deck catalog for its
picker, Open links, and generated PDF downloads instead of serving a fixed deck
snapshot. Local `TURBOSLIDE_PROJECT_DIR` and `TURBOSLIDE_DECK_DIR` configuration
may select a developer checkout and saved-deck collection.

To update, inspect the new upstream source, license notices, export signatures,
and transitive browser imports, then update the pin and run:

```sh
bun scripts/presentation-engine/build.ts --source /path/to/clean/Turboslide
bun scripts/presentation-engine/test-packed.ts
bun scripts/presentation-engine/test-boundaries.ts
```

The source argument must point at the pinned commit; it is archived rather
than used as a runtime dependency. Without it, the build clones the pinned
source. Run `bunx projen` and the affected package builds after refreshing the
artifacts. The packed-consumer test installs tarballs into an unrelated
temporary project, so it detects missing runtime files and declaration exports.

The upstream MIT license and its full third-party notices travel with each
artifact. Those notices include independent font and icon licenses, such as
Inter (SIL OFL) and Heroicons (MIT). The library artifacts do not bundle the
upstream font or artwork asset directories; host-provided brand assets need their own
redistribution and embedding authorization. Do not assume that a brand's
proprietary logo or font can be included in a published package or export.
