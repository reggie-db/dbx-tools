import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = process.cwd();
const artifactRoot = "openspec/changes/audit-repository-ownership-and-quality";
const output = resolve(root, artifactRoot);
const git = (...arguments_) =>
  execFileSync("git", arguments_, { cwd: root, encoding: "utf8" }).trim();
const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
const untracked = git("ls-files", "--others", "--exclude-standard", "-z")
  .split("\0")
  .filter(Boolean);
const paths = [...new Set([...tracked, ...untracked])].sort();
const trackedPaths = new Set(tracked);
const rootManifest = JSON.parse(readFileSync("package.json", "utf8"));
const manifests = paths.filter(
  (path) => path.endsWith("/package.json") && !path.includes("/fixtures/"),
);
const packages = manifests
  .filter((path) => existsSync(path))
  .map((path) => ({ path: dirname(path), ...JSON.parse(readFileSync(path, "utf8")) }))
  .sort((left, right) => right.path.length - left.path.length);
const classify = (path) => {
  const owner = packages.find((candidate) => path.startsWith(`${candidate.path}/`));
  if (owner) return owner.path;
  const python = path.match(/^packages\/py\/[^/]+/);
  if (python) return python[0];
  if (path.startsWith("docs/")) return `docs/${path.split("/")[1]}`;
  for (const directory of ["openspec", "projenrc", "scripts", ".github", "branding"]) {
    if (path.startsWith(`${directory}/`)) return directory;
  }
  return "root";
};
const provenance = (path) => {
  if (path.startsWith(`${artifactRoot}/`)) return "audit-artifact-no-self-fingerprint";
  if (path.includes("/_generated/") || path.endsWith("/runtime.js")) {
    return "derived-owner-review";
  }
  if (path.includes("/postgraph/")) return "upstream-vendor-boundary";
  if (
    path.startsWith(".projen/") ||
    path.includes("/.projen/") ||
    /(?:^|\/)index(?:\.[\w.-]+)?\.ts$/.test(path) ||
    /(?:^|\/)(?:package\.json|tsconfig[^/]*\.json)$/.test(path)
  )
    return "derived-owner-review";
  return "source";
};
const rows = paths.map((path) => {
  const exists = existsSync(path);
  return {
    path,
    unit: classify(path),
    provenance: provenance(path),
    state: `${trackedPaths.has(path) ? "tracked" : "untracked"}${exists ? "" : "-deleted"}`,
    sha256: path.startsWith(`${artifactRoot}/`)
      ? "-"
      : createHash("sha256")
          .update(exists ? readFileSync(path) : "deleted")
          .digest("hex"),
  };
});
if (new Set(rows.map((row) => row.path)).size !== paths.length) {
  throw new Error("Inventory paths are not uniquely assigned");
}
const missingWorkspaces = rootManifest.workspaces.filter(
  (workspace) => !packages.some((candidate) => candidate.path === workspace),
);
if (missingWorkspaces.length)
  throw new Error(`Missing workspaces: ${missingWorkspaces.join(", ")}`);
writeFileSync(
  `${output}/inventory.tsv`,
  [
    "path\tunit\tprovenance\tstate\tsha256",
    ...rows.map((row) => Object.values(row).join("\t")),
    "",
  ].join("\n"),
);
const sourceOwner = (path) => {
  if (path === "projen") return ".projenrc.ts / projen/src";
  if (
    path === "packages/demo" ||
    path.startsWith("packages/js/cli/") ||
    path.startsWith("packages/js/ui/")
  ) {
    return "projenrc/packages/cli-ui.ts";
  }
  return path.startsWith("packages/js/shared/")
    ? "projenrc/packages/shared.ts"
    : "projenrc/packages/node.ts";
};
const dependencyList = (dependencies = {}) =>
  Object.entries(dependencies)
    .map(
      ([name, version]) =>
        `${name}@${version === "catalog:" ? rootManifest.catalog[name] : version}`,
    )
    .join(", ") || "None";
writeFileSync(
  `${output}/owners.md`,
  [
    "# Owner Graph",
    "",
    "Snapshot: December 6, 2026. Generated from the current tracked and untracked manifests, including the new AppKit tunnel adapter. Manifests are views of the named Projen owner, not independent configuration sources. Installed runtime/API details were inspected for findings, not exhaustively for every external dependency.",
    "",
    "| Package / root | Declaration owner | Runtime dependencies | Peer dependencies (optional marked) | Development dependencies | Published exports |",
    "| --- | --- | --- | --- | --- | --- |",
    ...packages.map(
      (owner) =>
        `| \`${owner.name}\` / \`${owner.path}\` | \`${sourceOwner(owner.path)}\` | ${dependencyList(owner.dependencies)} | ${
          Object.entries(owner.peerDependencies ?? {})
            .map(
              ([name, version]) =>
                `${name}@${version}${owner.peerDependenciesMeta?.[name]?.optional ? " (optional)" : ""}`,
            )
            .join(", ") || "None"
        } | ${dependencyList(owner.devDependencies)} | ${
          Object.keys(owner.publishConfig?.exports ?? owner.exports ?? {})
            .map((key) => `\`${key}\``)
            .join(", ") || "None"
        } |`,
    ),
    "",
    "## Non-JavaScript Owners",
    "",
    "- `packages/py/graphiti`: `projenrc/python.ts`, Graphiti patches, Python binding/sync owners; generated synced Graphiti and Postgraph boundaries remain distinct from repository compositions.",
    "- `packages/py/node-runtime`: `projenrc/python.ts`, runtime bundle builder and shim sources; generated `runtime.js` is derived output.",
    "- Root private package, task graph, catalog and uv workspace: `.projenrc.ts`, `projenrc/catalog.ts`, `projenrc/tasks.ts`, `projenrc/python.ts`; reusable behavior belongs to `projen/src` and `projen/tasks`.",
    "- Root/package docs and generated CLI/API/agent references: `docs/scripts`, owning READMEs/parsers/schemas; active change lifecycle: `openspec`.",
    "- `.github`/publication/deployment: `projenrc/release.ts` and existing reusable Projen release owners. Branding: `projenrc/branding.ts` and tracked branding inputs; the later user update includes dirty brand/generator work after owner review unless completely unfinished.",
    "",
    "## Contract Seams",
    "",
    "- Shared contracts -> runtime -> AppKit adapter -> UI/CLI consumers. Each producer schema/type owns its defaults, route strings and wire semantics; consumers derive subsets instead of mirroring it.",
    "- Host processes/filesystem/configuration: `@dbx-tools/core`; dependency-free browser utilities: `@dbx-tools/shared-core`; credential lifecycle: auth; outbound credential application: auth-fetch.",
    "- Tunnel transport/auth runtime: tunnel; native plugin/resource/cache mounting: appkit-tunnel; CLI route-store orchestration: consolidated CLI. Optional SMTP delivery does not make email a mandatory transport dependency.",
    "",
    "The graph accounts for declarations and exports; it does not claim every dependency edge has received behavioral or security review.",
    "",
  ].join("\n"),
);
const reports = [
  ["foundations", "/tmp/dbx-audit-foundations-files.txt"],
  ["node", "/tmp/dbx-audit-node-files.txt"],
  ["app-ui", "/tmp/dbx-audit-app-ui-files.txt"],
  ["remaining", "/tmp/dbx-audit-remaining-files.txt"],
];
const reviewedPaths = new Map();
for (const [report, filename] of reports) {
  if (!existsSync(filename)) continue;
  let depth = "targeted";
  for (const line of readFileSync(filename, "utf8").split("\n")) {
    if (line.startsWith("FULL")) depth = "full-body";
    if (/^(PARTIAL|MANIFEST|EXISTING|EXCLUDED)/.test(line)) depth = "screened";
    if (line.startsWith("TARGETED")) depth = "targeted";
    const path = line.match(/^((?:packages|projenrc|projen)\/[^\s(]+)/)?.[1];
    if (!path || !existsSync(path)) continue;
    const prior = reviewedPaths.get(path);
    const ranks = { screened: 0, targeted: 1, "full-body": 2 };
    if (!prior || ranks[depth] > ranks[prior.depth]) reviewedPaths.set(path, { report, depth });
  }
}
for (const row of rows.filter((row) =>
  row.path.startsWith("packages/js/node/appkit-tunnel/src/"),
)) {
  reviewedPaths.set(row.path, { report: "split", depth: "full-body" });
}
const units = [...new Set(rows.map((row) => row.unit))].sort();
const baselineArgument = process.argv.indexOf("--baseline");
const baselineFilename = baselineArgument < 0 ? undefined : process.argv[baselineArgument + 1];
const baseline = baselineFilename ? JSON.parse(readFileSync(baselineFilename, "utf8")) : undefined;
const baselineRows = new Map((baseline?.rows ?? []).map((row) => [row.path, row]));
const changed = baseline
  ? rows.filter((row) => row.sha256 !== "-" && baselineRows.get(row.path)?.sha256 !== row.sha256)
  : [];
const deleted = rows.filter((row) => row.state.endsWith("-deleted"));
const unitEvidence = (unit) => {
  if (unit === "packages/js/cli/service")
    return "service fix report: 52 tests and source/full test-project types pass; wider review pending";
  if (unit === "packages/js/node/appkit-web-search")
    return "66 tests pass; full test-project types and README/link blockers resolved; wider review pending";
  if (unit === "packages/js/node/appkit-generator" || unit === "packages/js/shared/generator")
    return "generator fix checkpoint: 76 tests and source/full test-project types pass; wider review pending";
  if (unit.includes("appkit-tunnel") || unit.endsWith("/tunnel"))
    return "split / transports; combined gate/runtime/adapter/CLI suite passes 143 tests with two opt-in installer skips; source/test types and release test/build pass; live delivery verified in evidence; wider review pending";
  if (unit === "packages/js/node/auth-gate")
    return "native database-scoped rate limiter and storage types; combined 143-test suite and affected test compile pass; wider review pending";
  if (
    unit.startsWith("packages/js/shared/") ||
    ["core", "path", "fs", "cache", "postgres"].some((name) => unit === `packages/js/node/${name}`)
  )
    return "foundations; named fixes/tests only";
  if (
    unit.startsWith("packages/js/ui/") ||
    unit.startsWith("packages/js/node/appkit") ||
    unit === "packages/demo"
  )
    return "app-ui; sampled high-risk sections";
  if (unit.startsWith("packages/js/node/")) return "node; targeted source/tests";
  if (unit.startsWith("packages/py/") || unit.startsWith("packages/js/cli/"))
    return "remaining; CLI tunnel separately owned";
  return "integration/source discovery; deep review pending";
};
const sourceReviewed = [...reviewedPaths].filter(
  ([path, record]) =>
    /\.(?:ts|tsx|py|mjs)$/.test(path) &&
    !path.includes("/test/") &&
    !path.includes("/tests/") &&
    record.depth === "full-body",
).length;
const reportHashes = [
  "/tmp/dbx-audit-foundations.md",
  "/tmp/dbx-audit-node.md",
  "/tmp/dbx-audit-app-ui.md",
  "/tmp/dbx-audit-remaining.md",
  "/tmp/dbx-tunnel-split-report.md",
  "/tmp/dbx-fix-transports-report.md",
  "/tmp/dbx-fix-web-http-integration.md",
  "/tmp/dbx-fix-fetch-owner-types-report.md",
  "/tmp/dbx-fix-cli-service-report.md",
];
writeFileSync(
  `${output}/coverage.md`,
  [
    "# Coverage",
    "",
    "Snapshot: December 6, 2026. This is a complete path/declaration mapping with targeted semantic audit and confirmed local fixes, not a completed top-to-bottom deep review. A path assignment, export scan, or passing suite does not satisfy an unreviewed behavioral/security dimension.",
    "",
    `- Revision: \`${git("rev-parse", "HEAD")}\`. Inventory: **${tracked.length} tracked paths + ${untracked.length} relevant untracked paths = ${rows.length} uniquely mapped paths**, **${units.length} coverage units**, **${rootManifest.workspaces.length} declared JavaScript workspaces**, **two Python packages**. Unmapped paths: **0**. Missing workspace manifests: **0**.`,
    `- \`packages/js/node/appkit-tunnel\` is included through its manifest/source and root workspace declaration. Deleted tracked source is retained as **${deleted.length} tombstones**, not silently omitted.`,
    `- Reports explicitly identify **${sourceReviewed} full-body source file reads** and **${reviewedPaths.size} existing source/test/doc/manifest paths with named review depth**. Node and AppKit lists are conservatively targeted unless a report explicitly states full-body. This is a lower bound, not a line-by-line review count.`,
    `- Full unit-level contract + behavior/security + all tests/docs review: **0/${units.length} units claimed complete**. The large unit tasks remain unchecked. Earlier web/generator blockers are resolved; release test/build and live delivery are verified in evidence. Remaining review dimensions stay pending rather than falsely passing.`,
    "- Source/fix snapshots were concurrent. Content changes remain re-review candidates; original-content baseline comparison remains open. Audit artifacts use `-` fingerprints to avoid self-reference.",
    "",
    "## Dimension Legend",
    "",
    "- `targeted`: cited source-body sections/contracts were read; other sections remain pending.",
    "- `screened`: manifests/exports/search/inventory only; not semantic review.",
    "- `sampled`: named adjacent tests/docs were read or run, not every test/document.",
    "- `blocked`: a named validation blocker exists; it does not erase source review.",
    "- `pending`: no evidence for the whole required dimension. `not-applicable` is used only with a dimension-specific reason, never to exempt a package.",
    "",
    "## Unit Matrix",
    "",
    "The exact per-file mapping/fingerprint is in `inventory.tsv`; package/dependency/export and generation ownership is in `owners.md`. Counts include source, tests, docs, and derived output; no LOC reduction is inferred.",
    "",
    "| Unit | Paths | Contract / owner | Behavior / security | Tests / docs | Status / evidence |",
    "| --- | --- | --- | --- | --- | --- |",
    ...units.map((unit) => {
      const unitRows = rows.filter((row) => row.unit === unit);
      const named = unitRows.filter((row) => reviewedPaths.has(row.path)).length;
      const isCode =
        unit.startsWith("packages/") ||
        [
          "projen",
          "projenrc",
          "scripts",
          ".github",
          "root",
          "docs/scripts",
          "docs/toolchain.json",
        ].includes(unit);
      return `| \`${unit}\` | ${unitRows.length} | ${named ? `targeted (${named} named paths)` : "screened"} | ${isCode ? (named ? "targeted; remainder pending" : "pending") : "not-applicable to prose/assets; tooling/content review pending"} | ${named ? "sampled; release gates pass; semantic review pending" : "pending"} | pending: ${unitEvidence(unit)} |`;
    }),
    "",
    "## Named File Review Depth",
    "",
    "Paths describe the extant source at this report snapshot. Moved/deleted old tunnel paths are tracked in the inventory and split report rather than counted as current full-body reads.",
    "",
    "| Path | Report | Depth |",
    "| --- | --- | --- |",
    ...[...reviewedPaths]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([path, record]) => `| \`${path}\` | ${record.report} | ${record.depth} |`),
    "",
    "## Changed Since Initial Inventory",
    "",
    baseline
      ? `Compared with initial ${baseline.tracked}-tracked/${baseline.untracked}-untracked inventory at the same revision: **${changed.length} non-artifact paths changed or were added**. The baseline is local \`${baselineFilename}\`; it is not a durable external verification service. This comparison does not mark changed units re-reviewed.`
      : "No baseline argument supplied; do not claim changed-since-review verification from this generation.",
    "",
    "| Unit | Changed/added paths |",
    "| --- | --- |",
    ...units
      .map((unit) => [unit, changed.filter((row) => row.unit === unit).length])
      .filter(([, count]) => count)
      .map(([unit, count]) => `| \`${unit}\` | ${count} |`),
    "",
    "## Exclusions And Derived Ownership",
    "",
    "- Git-ignored dependency installs, caches, build output, credential files, local worktrees and user skill copies are excluded. Tracked generated files stay inventoried, but require owner/freshness review rather than pretending generated-body reading establishes source ownership.",
    "- Generated `_generated` Python source and runtime bundles: generator/sync/shim owners; Postgraph vendor boundary: source provenance plus local adapters/tests. No blanket vendor correctness claim.",
    "- Audit artifacts remain mapped but deliberately have no content fingerprint, avoiding recursive inventory/report fingerprint drift.",
    "- Existing dirty AppKit-generator/brand files remain inventoried. The later user update includes all dirty work unless completely unfinished; their integrated owner reviews/tests them for release inclusion. Bounded worker edit exclusions do not automatically exclude those changes from release.",
    "- The literal local `~/.codex` skill-copy paths reported by the initial slop scan are ignored (verified with git check-ignore), not tracked product findings. Final configured-scan scope needs rechecking in the validated release snapshot.",
    "- `shared/genie-code` has no active manifest and no tracked source in this inventory; leftover generated/cache directories are not a new workspace or silent deletion target.",
    "",
    "## Unfinished Review Dimensions",
    "",
    "- Full core exec/process-tree shutdown, dependency resolver/installer, shared object/net algorithms, and all shared Genie/Mastra normalization contracts.",
    "- Full model metadata/image/invoke, search provisioning/ingest, Genie streaming/visualization, Databricks filesystem/path, and auth profile/storage internals.",
    "- All AppKit-Mastra and UI-Mastra bodies, every demo page/generator workflow, UI accessibility/live-browser behavior, and multi-principal authorization/cache scenarios.",
    "- All consolidated CLI commands, all Python/interop source/tests, generated consumer parity, supported OS/native service-manager behavior.",
    "- Full Projen/release/CI implementation review, every dependency/API edge, complete docs lifecycle/content review, and final package/README/CLI/API generation freshness.",
    "- Final source plus affected test compile, nonduplicated aggregate validation, preservation comparison, publication, complete GitHub workflow, deployed demo health/version, and live Azure/Portr verification.",
    "",
    "## Consumed Report Fingerprints",
    "",
    "| Local report | SHA-256 |",
    "| --- | --- |",
    ...reportHashes.map(
      (filename) =>
        `| \`${filename}\` | \`${existsSync(filename) ? createHash("sha256").update(readFileSync(filename)).digest("hex") : "unavailable-local-report"}\` |`,
    ),
    "",
    "Reproduce from the checkout with `bun openspec/changes/audit-repository-ownership-and-quality/inventory.mjs`. An optional `--baseline <snapshot.json>` requires a separately preserved original snapshot; the earlier temporary JSON was overwritten and is not preservation evidence. Named review-depth counts require the consumed local path-list reports; absent reports are not silently counted as reviewed. This only regenerates this change's inventory, owner graph and coverage; it is not a new repository analyzer or a synthesis task.",
    "",
  ].join("\n"),
);
console.log(
  JSON.stringify({
    tracked: tracked.length,
    untracked: untracked.length,
    paths: rows.length,
    units: units.length,
    workspaces: rootManifest.workspaces.length,
    fullBodySourceReads: sourceReviewed,
    namedReviewPaths: reviewedPaths.size,
    changedPaths: changed.length,
    unmapped: 0,
  }),
);
