# Presentation engine distribution

The `vendor/turboslide-engine` workspace packages are library artifacts built from
Turboslide commit `61a3e1e6a647ea64f769be2d3fee4210da52fed6`. The source
repository and patches are recorded in `vendor/turboslide-engine/source.json` and
`patches/`. The build archives the pinned
commit, applies the patch, installs through the configured Bun registry, and
bundles selected native entrypoints. It does not use uncommitted source changes.

The three artifacts deliberately have different consumers:

| Artifact | Consumer | Contents |
| --- | --- | --- |
| `presentation-engine-schema` | shared, Node, browser | Native deck, mutation, reducer, and validation entrypoints with declarations |
| `presentation-engine-browser` | UI only | Native slide render and editor primitives |
| `presentation-engine-server` | Node only | Native PPTX, scene extraction, PDF builders, MCP executable, and standalone viewer builder |

The narrow fork patch adds optional theme-bundle and font-source injection to
native scene/PDF rendering and passes the existing native asset resolver
through those exports. The existing browser-injection option remains
unchanged. The native renderer and export algorithms remain
upstream-owned. Do not import Studio, Chrome, local stores, rooms, account
handling, or upstream CLI modules into shared or UI packages. The server-only
MCP executable intentionally bundles the upstream CLI action dispatcher behind
its native stdio protocol so host applications can connect without importing
those internals. The browser artifact currently includes
`@paper-design/shaders` because the upstream editor imports its material mount;
shader documents remain outside the supported embedded presentation subset.

The viewer builder uses the native standalone runtime for touch navigation and
the renderer's font-source injection to embed the saved deck's fonts. It runs
with Node because the upstream standalone source loader uses Node's TypeScript
stripping API. Native theme and web-font assets ship inside the server artifact
and remain outside the browser/shared dependency graphs. The demo reads the current native saved-deck catalog for its
picker, Open links, and generated PDF downloads instead of serving a fixed deck
snapshot. Local `TURBOSLIDE_PROJECT_DIR` and `TURBOSLIDE_DECK_DIR` configuration
selects the scratch checkout used by the MCP sidecar and viewer.

To update, inspect the new upstream source, license notices, export signatures,
and transitive browser imports; update the pin and rebase the patch. Then run:

```sh
bun scripts/presentation-engine/build.ts --source /path/to/clean/Turboslide
bun scripts/presentation-engine/test-packed.ts
bun scripts/presentation-engine/test-boundaries.ts
```

Use `--group server` when refreshing only the MCP/viewer artifact so unchanged
browser and schema bundles are not rebuilt.

The source argument must point at the pinned commit; it is archived rather
than used as a runtime dependency. Without it, the build clones the pinned
source. Run `bunx projen` and the affected package builds after refreshing the
artifacts. The packed-consumer test installs tarballs into an unrelated
temporary project, so it detects missing runtime files and declaration exports.

The upstream MIT license and its full third-party notices travel with each
artifact. Those notices include independent font and icon licenses, such as
Inter (SIL OFL) and Heroicons (MIT). The artifacts do not bundle the upstream
font or artwork asset directories; host-provided brand assets need their own
redistribution and embedding authorization. Do not assume that a brand's
proprietary logo or font can be included in a published package or export.
